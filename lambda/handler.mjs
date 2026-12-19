// FoodSleigh - AWS Lambda handler.
// build-lambda.ps1 puts js/logic.js on top of this file to make lambda/index.mjs,
// so the server uses exactly the same rules as the browser.
//
// Settings (Lambda > Configuration > Environment variables):
//   TABLE_NAME      DynamoDB table, partition key "id" (String). Default: foodsleigh
//   MODEL_ID        Bedrock model or inference profile ID that can read images
//   BEDROCK_REGION  (optional) region where that model is enabled
//   PHOTO_BUCKET    (optional) S3 bucket to keep the food photos in

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.TABLE_NAME || 'foodsleigh';
const STATE_ID = 'state';
const MODEL_ID = process.env.MODEL_ID || '';
const BUCKET = process.env.PHOTO_BUCKET || '';
const bedrock = new BedrockRuntimeClient(process.env.BEDROCK_REGION ? { region: process.env.BEDROCK_REGION } : {});
const s3 = new S3Client({});

// ---------- saving the state ----------

async function load() {
  const r = await db.send(new GetCommand({ TableName: TABLE, Key: { id: STATE_ID } }));
  if (!r.Item) return { state: emptyState(), version: 0 };
  return { state: Object.assign(emptyState(), r.Item.state), version: r.Item.version };
}

// Save only if nobody else saved in between (otherwise the caller tries again).
async function save(state, version) {
  const params = {
    TableName: TABLE,
    Item: { id: STATE_ID, state: state, version: version + 1 }
  };
  if (version) {
    params.ConditionExpression = 'version = :v';
    params.ExpressionAttributeValues = { ':v': version };
  } else {
    params.ConditionExpression = 'attribute_not_exists(id)';
  }
  await db.send(new PutCommand(params));
}

// ---------- the AI photo estimate ----------

const PROMPT = `You help wedding caterers in India donate leftover food to NGOs.
Look at the photo and estimate how much UNTOUCHED food is left in the serving or cooking vessel.
Use size clues: serving spoons, plates, hands, burner, the vessel's shape and rim.
Food already on guests' used plates is "plate waste" and must never be donated.

Reply with ONLY this JSON, no other text:
{
  "is_food": true or false,
  "plate_waste": true or false,
  "food": "rice" | "biryani" | "curry" | "sabzi" | "sweet" | "other",
  "food_name": "short name, e.g. Veg biryani",
  "looks_veg": true, false, or null if you cannot tell,
  "container": "short description of the vessel",
  "container_litres": full capacity of the vessel in litres,
  "fill_percent": how full it is, 0-100,
  "scale_clues": "what in the photo told you the size",
  "litres_low": lowest likely litres of food left,
  "litres_high": highest likely litres of food left,
  "confidence": "low" | "medium" | "high",
  "reasoning": "2-3 short, simple sentences a caterer understands",
  "warnings": ["anything worrying, e.g. food looks spoiled, several dishes mixed, vessel only partly visible"]
}
If there are several dishes, estimate the main one and mention the others in warnings.`;

// Turn the model's reply into safe, checked numbers.
function cleanAi(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  let raw;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch (e) {
    throw userError('The AI could not read this photo. Try another photo, or estimate by hand.');
  }
  const food = FOODS[raw.food] ? raw.food : 'other';
  const capacity = clampNum(raw.container_litres, 0, 500, 0);
  const fill = clampNum(raw.fill_percent, 0, 100, 0);
  let lo = clampNum(raw.litres_low, 0, 500, NaN);
  let hi = clampNum(raw.litres_high, 0, 500, NaN);
  if (!isFinite(lo) || !isFinite(hi)) {
    lo = capacity * fill / 100 * 0.85;
    hi = capacity * fill / 100 * 1.15;
  }
  return {
    isFood: raw.is_food !== false,
    plateWaste: raw.plate_waste === true,
    food: food,
    foodName: cleanText(raw.food_name, 60) || FOODS[food].label,
    veg: raw.looks_veg === true ? true : raw.looks_veg === false ? false : null,
    container: cleanText(raw.container, 80),
    containerLitres: capacity,
    fillPercent: fill,
    scaleClues: cleanText(raw.scale_clues, 200),
    confidence: ['low', 'medium', 'high'].indexOf(raw.confidence) !== -1 ? raw.confidence : 'low',
    reasoning: cleanText(raw.reasoning, 400),
    warnings: (Array.isArray(raw.warnings) ? raw.warnings : [])
      .slice(0, 4).map(function (w) { return cleanText(w, 150); }).filter(Boolean),
    litresLow: round1(Math.min(lo, hi)),
    litresHigh: round1(Math.max(lo, hi))
  };
}

async function estimate(body) {
  if (!MODEL_ID) throw userError('The AI is not set up yet (MODEL_ID is empty). Estimate by hand for now.');
  const b64 = String(body.image || '');
  if (!b64 || b64.length > 4000000) throw userError('The photo is missing or too big.');
  const bytes = Buffer.from(b64, 'base64');

  let photoKey = '';
  if (BUCKET) {
    photoKey = 'photos/' + new Date().toISOString().slice(0, 10) + '/' +
      Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: photoKey, Body: bytes, ContentType: 'image/jpeg' }));
  }

  let r;
  try {
    r = await bedrock.send(new ConverseCommand({
      modelId: MODEL_ID,
      messages: [{
        role: 'user',
        content: [
          { image: { format: 'jpeg', source: { bytes: bytes } } },
          { text: PROMPT }
        ]
      }],
      inferenceConfig: { maxTokens: 800, temperature: 0 }
    }));
  } catch (e) {
    console.error('Bedrock error', e);
    throw userError('The AI service said: ' + e.name + '. Check MODEL_ID, region and model access. Estimate by hand for now.');
  }
  const text = ((r.output && r.output.message && r.output.message.content) || [])
    .map(function (c) { return c.text || ''; }).join('');
  const ai = cleanAi(text);
  return Object.assign({ ai: ai, photoKey: photoKey }, portions(ai.food, ai.litresLow, ai.litresHigh));
}

// ---------- the web endpoint ----------

function reply(code, obj) {
  return {
    statusCode: code,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(obj)
  };
}

export const handler = async (event) => {
  const method = (event.requestContext && event.requestContext.http && event.requestContext.http.method) || 'GET';
  let body = {};
  if (method === 'POST') {
    try {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body;
      body = JSON.parse(raw || '{}');
    } catch (e) {
      return reply(400, { error: 'Bad request' });
    }
  } else if (method !== 'GET') {
    return reply(405, { error: 'Use GET or POST' });
  }

  try {
    if (method === 'POST' && body.action === 'estimate') return reply(200, await estimate(body));

    for (let attempt = 0; attempt < 3; attempt++) {
      const loaded = await load();
      const state = loaded.state;
      const now = Date.now();
      let result = null;
      let changed;
      if (method === 'POST') {
        result = runAction(state, body.action, body.data, now);
        changed = true;
      } else {
        changed = refresh(state, now);   // reading also moves offers and expiries on
      }
      if (changed) {
        try {
          await save(state, loaded.version);
        } catch (e) {
          if (e.name !== 'ConditionalCheckFailedException') throw e;
          continue;                      // someone else saved first: load again and retry
        }
      }
      return reply(200, { state: state, result: result, now: now });
    }
    return reply(409, { error: 'Busy, please try again' });
  } catch (e) {
    if (e.userError) return reply(400, { error: e.message });
    console.error(e);
    return reply(500, { error: 'Something went wrong on the server.' });
  }
};

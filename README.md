# 🛷 FoodSleigh

**Santa has a sleigh. Now every wedding has one too.**

Winter is India's wedding season. After the guests leave, big vessels of untouched food are often thrown away, while people nearby go to sleep hungry.

With FoodSleigh, the caterer clicks **one photo** of the leftover food. **AI estimates how many people it can feed**, and FoodSleigh offers it to the nearest NGO or shelter that has **raised its hand** for food tonight.

## How it works

1. **Load the Sleigh** (caterer). Photo → Amazon Bedrock estimates the food, the vessel and how full it is → FoodSleigh turns that into kg and plates (a low–high range). The caterer confirms the number of plates, veg/non-veg, cooking time and location.
2. **Make a Wish** (NGO). The NGO says how many people it can feed, how far it can travel to collect, and until what time.
3. **Wish granted.** FoodSleigh picks the best NGO. It considers:
   - distance
   - whether the size fits (food for 55 goes to an NGO feeding about 55, not 500)
   - veg or non-veg
   - food safety: nothing is offered more than **4 hours after cooking**
4. **Sleigh on its way.** The NGO has 30 minutes to accept, then the next NGO is asked. The NGO marks the food delivered with the number of people fed, and the family gets a "Our wedding was a Santa" card to share.

### Safety rules built in
- Only **untouched** food from serving vessels. The AI flags food from guests' plates, and it can't be sent.
- The caterer must confirm the food was kept covered.
- Food is never offered more than `SAFE_HOURS` (4) hours after cooking. You can change this number in `js/logic.js`.
- The AI gives a **range** with its reasoning, and the caterer confirms the final number. It starts at the **lower** number, so nobody is promised food that isn't there.

## Built on AWS

| Service | What it does |
|---|---|
| **Amazon Bedrock** | Reads the food photo: what food, which vessel, how full, plus its reasoning and any warnings |
| **AWS Lambda** (Function URL) | The API: estimates, wishes, matching, accept, deliver |
| **Amazon DynamoDB** | Stores wishes and donations |
| **Amazon S3** | Keeps the food photos |
| **AWS Amplify Hosting** | Hosts the website |

## Files

```
index.html, donate.html, ngo.html   the three pages
css/style.css                       the look
js/logic.js                         ALL the rules (estimates, matching, safety). Used by the browser AND Lambda
js/api.js                           talks to AWS, or keeps data in the browser in test mode
js/common.js                        helpers (places, times)
js/fx.js                            the fun bits: snow, confetti, count-ups, chips, steppers, countdowns
js/home.js, donate.js, ngo.js       the code for each page
js/config.js                        paste your Lambda URL here
lambda/handler.mjs                  the Lambda code (DynamoDB, Bedrock, S3)
build-lambda.ps1                    joins logic.js + handler.mjs into lambda/index.mjs
```

---

## 1. Try it without AWS (test mode)

1. Open `index.html` in Chrome or Edge.
2. Open `ngo.html` in a **second tab** and make a wish (choose a demo place, such as Jubilee Hills).
3. In the first tab, go to **We have leftover food** → **Or estimate by hand** → **Send the Sleigh** (choose Banjara Hills).
4. Watch the NGO tab get the offer, accept it, and mark it delivered.

In test mode the AI photo check is off, because it needs AWS.

## 2. Put it on AWS

Use one region for everything, for example **Asia Pacific (Mumbai) ap-south-1**.

### a) DynamoDB table
DynamoDB → **Create table**
- Table name: `foodsleigh`
- Partition key: `id` (String)
- Everything else: leave as it is → **Create table**

### b) S3 bucket for photos (optional, but good to show)
S3 → **Create bucket**
- Name: something unique, such as `foodsleigh-photos-<your-name>`
- Keep **Block all public access** ON → **Create bucket**

### c) Bedrock model
Bedrock → **Model catalog**
1. Choose a model that can read images, such as **Claude** (Anthropic) or **Amazon Nova Lite**.
2. If it asks for access, request it. Claude may ask for a short use-case form.
3. Copy its **model ID**. If the page shows an **inference profile ID** (it starts with `apac.`, `us.` or `global.`), use that instead.

Bedrock charges per photo. Each photo is a very small amount, but it isn't free tier.

### d) Lambda function
Lambda → **Create function**
- Name: `foodsleigh`
- Runtime: **Node.js 22.x** → **Create**

Then:
1. On your computer, right-click `build-lambda.ps1` → **Run with PowerShell**. This makes `lambda/index.mjs`.
2. In the Lambda **Code** tab, open `index.mjs`, delete everything, paste in **all** of `lambda/index.mjs`, and click **Deploy**.
3. **Configuration → General configuration → Edit**: Timeout **30 sec**, Memory **512 MB**.
4. **Configuration → Environment variables → Edit**:

   | Key | Value |
   |---|---|
   | `TABLE_NAME` | `foodsleigh` |
   | `MODEL_ID` | the ID you copied in step c |
   | `PHOTO_BUCKET` | your bucket name (or leave it out) |
   | `BEDROCK_REGION` | only if your model is in a different region |

### e) Permissions
**Configuration → Permissions →** click the role name → **Add permissions → Create inline policy → JSON**. Paste this, put your bucket name in, then **Create**:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["dynamodb:GetItem", "dynamodb:PutItem"],
      "Resource": "arn:aws:dynamodb:*:*:table/foodsleigh" },
    { "Effect": "Allow", "Action": ["bedrock:InvokeModel"], "Resource": "*" },
    { "Effect": "Allow", "Action": ["s3:PutObject"],
      "Resource": "arn:aws:s3:::YOUR-BUCKET-NAME/photos/*" }
  ]
}
```

### f) Function URL
**Configuration → Function URL → Create function URL**
- Auth type: **NONE**
- Turn on **CORS**:
  - Allow origin: `*`
  - Allow methods: `GET`, `POST`
  - Allow headers: `content-type`
- **Save**, then copy the URL.

### g) Connect the website
Open `js/config.js` and paste the URL:
```js
window.FOODSLEIGH_CONFIG = { apiUrl: 'https://xxxx.lambda-url.ap-south-1.on.aws/' };
```

### h) Host on Amplify
Amplify → **Create new app** → either **Deploy without Git** (upload a zip of this folder) or connect the GitHub repo. Open the Amplify link on two phones: one as the caterer, one as the NGO.

### If something goes wrong
- **"The AI service said: AccessDeniedException"**: model access isn't granted yet, or the role is missing `bedrock:InvokeModel`.
- **"ValidationException"**: the model ID is wrong, or the model needs an inference profile ID. Copy that ID instead.
- **"No connection"**: check that the URL in `config.js` is right and that CORS is on.
- **Logs:** Lambda → **Monitor → View CloudWatch logs**.

## Note for the demo
There is no login yet: anyone with the link can act as a caterer or an NGO. That's fine for a demo. A real launch would add verified NGO accounts.

# Feature: demo-sentiment-api

## Summary

A single .NET application that hosts both a Blazor Server UI and a REST API for sentiment analysis. The Blazor page presents a text input field and submit button; when submitted, it calls the local API endpoint. The API endpoint delegates to a service layer that calls the Mistral LLM API to determine sentiment, returning a numeric score between -1 (very negative) and 1 (very positive). The UI then renders the score with human-readable descriptive wording (e.g., "Positive", "Negative", "Neutral"). The entire app starts with a single `dotnet run` command from the `samples/sentimentParser/` directory.

---

## Project Structure

```
samples/sentimentParser/
├── SentimentParser.sln
├── SentimentParser/
│   ├── SentimentParser.csproj
│   ├── Program.cs                      # Host builder, service registration, middleware
│   ├── appsettings.json                # Mistral API configuration
│   ├── appsettings.Development.json
│   ├── Controllers/
│   │   └── SentimentController.cs      # POST /api/sentiment endpoint
│   ├── Services/
│   │   ├── ISentimentService.cs        # Interface
│   │   └── MistralSentimentService.cs  # Calls Mistral API, parses score
│   ├── Models/
│   │   ├── SentimentRequest.cs         # Inbound DTO
│   │   └── SentimentResponse.cs        # Outbound DTO
│   ├── Pages/
│   │   ├── _Host.cshtml
│   │   └── Index.razor                 # Blazor page with form + result display
│   └── wwwroot/
│       └── css/
│           └── site.css
└── ...
```

---

## Inputs

### API Endpoint

| Aspect | Detail |
|---|---|
| Method | `POST` |
| Path | `/api/sentiment` |
| Content-Type | `application/json` |
| Request body | `{ "text": "string" }` where `text` is the input to analyze |
| Constraint | `text` may be empty, any length, any language (UTF-8) |

### Blazor UI

| Aspect | Detail |
|---|---|
| Input control | Single-line text input (`<input>` or `<textarea>`) |
| Submit trigger | Clicking a "Analyze Sentiment" button |
| Startup UI | Page loads at application root (`/`) |

---

## Outputs

### API Endpoint

| Aspect | Detail |
|---|---|
| Status (success) | `200 OK` |
| Response body | `{ "score": 0.75 }` |
| Score range | `double` between -1.0 and 1.0 inclusive |
| Error states | See Behavior section |

### Blazor UI

The page displays the following after a successful analysis:

1. **The numeric score** — displayed with two decimal places (e.g., `0.75`)
2. **A descriptive label** — derived from the score value per the table below
3. **Optional: color coding** — green for positive, grey for neutral, red for negative

| Score Range | Label |
|---|---|
| 0.34 to 1.0 | "Positive" |
| -0.33 to 0.33 | "Neutral" |
| -1.0 to -0.34 | "Negative" |

---

## Behavior

### Normal flow (API)

1. `POST /api/sentiment` receives a `SentimentRequest` with a `text` field
2. `SentimentController` validates the model; if `text` is `null`, returns `400 Bad Request`
3. `SentimentController` calls `ISentimentService.AnalyzeAsync(text)`
4. `MistralSentimentService` constructs a prompt instructing Mistral to return **only a single JSON number** between -1 and 1 representing sentiment (no other text in the response)
5. The service sends the request to the Mistral chat completions endpoint using the configured model and API key
6. The service parses the response — extracts the number from the assistant's reply
7. The service returns the score as a `double` clamped to [-1.0, 1.0]
8. The controller wraps the score in `SentimentResponse` and returns `200 OK`

### Normal flow (Blazor UI)

1. User navigates to `/` — sees the text input and submit button
2. User types text (or leaves it empty) and clicks "Analyze Sentiment"
3. Blazor component calls `POST /api/sentiment` via `HttpClient`
4. On success, the component maps the score to a label and renders both
5. The input field remains editable for a new query

### Error conditions

| Scenario | API Behavior | UI Behavior |
|---|---|---|
| `text` is `null` in body | `400 Bad Request` with error message | Display error: "Invalid request" |
| Mistral API key not configured | `503 Service Unavailable` with descriptive message | Display error: "Sentiment service is not configured" |
| Mistral API returns non-JSON/unparseable | `502 Bad Gateway` | Display error: "Could not analyze sentiment, please try again" |
| Mistral API times out or is unreachable | `504 Gateway Timeout` | Display error: "Sentiment service timed out, please try again" |
| Mistral rate-limit exceeded | `429 Too Many Requests` (forwarded or wrapped) | Display error: "Service is busy, please wait and try again" |
| Empty string `text` (`""`) | Processed normally — forwarded to Mistral | Display result normally (Mistral will likely return ~0.0) |

### Configuration

The Mistral API settings are read from `appsettings.json` under a `Mistral` section:

```json
{
  "Mistral": {
    "ApiKey": "",              // set via user secrets or env var MISTRAL_API_KEY
    "Model": "mistral-small-latest",
    "Endpoint": "https://api.mistral.ai/v1/chat/completions",
    "TimeoutSeconds": 30
  }
}
```

The `ApiKey` should be overrideable via:
- Environment variable `MISTRAL_API_KEY`
- .NET User Secrets (development)
- Direct value in `appsettings.json`

### Prompt design

The prompt sent to Mistral should be:

```
You are a sentiment analysis assistant. Given a piece of text, return ONLY a single JSON number between -1.0 and 1.0 representing the sentiment, where -1.0 is very negative, 0.0 is neutral, and 1.0 is very positive. Do not include any other text, explanation, or formatting.

Text: "{text}"

Score:
```

The service should attempt to parse the response as a JSON number. If parsing fails (e.g., the model returns extra text), the service should fall back to extracting the first numeric pattern found. If no number can be extracted, it should throw an exception resulting in a `502 Bad Gateway`.

---

## Examples

### Example 1: Positive sentiment

**Request:**
```
POST /api/sentiment
Content-Type: application/json

{ "text": "This product is absolutely wonderful! I love it." }
```

**Response:**
```
200 OK
Content-Type: application/json

{ "score": 0.92 }
```

**UI display:**
> Score: **0.92 — Positive** (shown in green)

### Example 2: Negative sentiment

**Request:**
```
POST /api/sentiment
Content-Type: application/json

{ "text": "Terrible experience, worst purchase ever." }
```

**Response:**
```
200 OK
Content-Type: application/json

{ "score": -0.87 }
```

**UI display:**
> Score: **-0.87 — Negative** (shown in red)

### Example 3: Neutral / empty text

**Request:**
```
POST /api/sentiment
Content-Type: application/json

{ "text": "" }
```

**Response:**
```
200 OK
Content-Type: application/json

{ "score": 0.0 }
```

**UI display:**
> Score: **0.00 — Neutral** (shown in grey)

---

## Acceptance Criteria

- [ ] Running `dotnet run` from `samples/sentimentParser/` starts the application on a local port (e.g., `https://localhost:5001`)
- [ ] A Blazor page loads at the root URL (`/`) with a text input and "Analyze Sentiment" button
- [ ] Typing text and clicking submit calls the local API and displays the score with a descriptive label
- [ ] `POST /api/sentiment` returns `200 OK` with `{ "score": <double> }` for valid input
- [ ] `POST /api/sentiment` returns `400 Bad Request` when `text` is `null`
- [ ] The `MistralSentimentService` constructs the correct prompt, sends it to the Mistral API, and parses the numeric score
- [ ] The API key is configurable via `MISTRAL_API_KEY` environment variable or `appsettings.json`
- [ ] The score is clamped to the range [-1.0, 1.0]
- [ ] Error states (missing API key, Mistral timeout, unparseable response) return appropriate HTTP status codes and show user-friendly messages in the UI
- [ ] The project builds with `dotnet build` with no warnings (or only documented/suppressed warnings)
- [ ] The UI gracefully handles loading state while the API call is in progress (button disabled, "Analyzing..." text)
- [ ] The application is a single .NET project (no separate frontend/backend projects)

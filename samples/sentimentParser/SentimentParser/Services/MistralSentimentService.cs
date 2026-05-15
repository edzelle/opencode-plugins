using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using SentimentParser.Models;

namespace SentimentParser.Services;

/// <summary>
/// Sentiment service that uses the Mistral LLM API to analyze text sentiment.
/// </summary>
public class MistralSentimentService : ISentimentService
{
    private const string SystemPrompt =
        "You are a sentiment analysis assistant. Given a piece of text, evaluate its emotional tone" +
        "and return ONLY vlaid JSON with no other text:" +
        "between -1.0 and 1.0 representing the sentiment, where -1.0 is very negative, 0.0 is neutral, " +
        "and 1.0 is very positive.";

    private const string ParseErrorMessage = "Could not parse the API response.";

    private readonly HttpClient _httpClient;
    private readonly MistralOptions _options;

    public MistralSentimentService(HttpClient httpClient, IOptions<MistralOptions> options)
    {
        _httpClient = httpClient;
        _options = options.Value;
    }

    /// <summary>
    /// Analyzes the sentiment of the given text by calling the Mistral API.
    /// Constructs a prompt, sends it to Mistral, and parses the numeric score response.
    /// </summary>
    /// <inheritdoc/>
    public async Task<double> AnalyzeAsync(string text)
    {
        if (string.IsNullOrEmpty(_options.ApiKey))
        {
            throw new InvalidOperationException("API key is not configured.");
        }

        var requestBody = BuildRequestBody(text, _options.Model);
        var request = CreateHttpRequest(requestBody);

        var response = await _httpClient.SendAsync(request);

        var body = await response.Content.ReadAsStringAsync();

        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException(
                $"The API returned status code {(int)response.StatusCode}",
                null,
                response.StatusCode);
        }

        var content = ExtractContentFromResponse(body);

        if (string.IsNullOrEmpty(content))
        {
            throw new FormatException(ParseErrorMessage);
        }

        var score = ParseScore(content);
        return Math.Clamp(score, -1.0, 1.0);
    }

    private static object BuildRequestBody(string text, string model)
    {
        return new
        {
            model,
            messages = new[]
            {
                new
                {
                    role = "system",
                    content = SystemPrompt
                },
                new
                {
                    role = "user",
                    content = $"Text: \"{text}\"\n\nScore:"
                }
            },
            temperature = 0
        };
    }

    private HttpRequestMessage CreateHttpRequest(object requestBody)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, _options.Endpoint);
        request.Headers.Add("Authorization", $"Bearer {_options.ApiKey}");
        request.Content = JsonContent.Create(requestBody);
        return request;
    }

    private static string? ExtractContentFromResponse(string body)
    {
        try
        {
            var doc = JsonDocument.Parse(body);
            return doc.RootElement
                .GetProperty("choices")[0]
                .GetProperty("message")
                .GetProperty("content")
                .GetString();
        }
        catch
        {
            throw new FormatException(ParseErrorMessage);
        }
    }

    private static double ParseScore(string content)
    {
        if (double.TryParse(content, NumberStyles.Float, CultureInfo.InvariantCulture, out var score))
        {
            return score;
        }

        var match = Regex.Match(content, @"-?\d+\.?\d*");
        if (match.Success && double.TryParse(match.Value, NumberStyles.Float, CultureInfo.InvariantCulture, out score))
        {
            return score;
        }

        throw new FormatException(ParseErrorMessage);
    }
}

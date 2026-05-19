namespace SentimentParser.Models;

/// <summary>
/// Configuration options for the Mistral API client.
/// </summary>
public class MistralOptions
{
    /// <summary>
    /// Configuration section name in appsettings.json.
    /// </summary>
    public const string SectionName = "Mistral";

    /// <summary>
    /// Mistral API key. Can be overridden via MISTRAL_API_KEY environment variable.
    /// </summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>
    /// Mistral model identifier (e.g. "mistral-small-latest").
    /// </summary>
    public string Model { get; set; } = "mistral-small-latest";

    /// <summary>
    /// Full URL to the Mistral chat completions endpoint.
    /// </summary>
    public string Endpoint { get; set; } = "https://api.mistral.ai/v1/chat/completions";

    /// <summary>
    /// Timeout in seconds for HTTP requests to the Mistral API.
    /// </summary>
    public int TimeoutSeconds { get; set; } = 30;
}

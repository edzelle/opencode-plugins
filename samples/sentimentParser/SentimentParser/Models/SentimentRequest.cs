namespace SentimentParser.Models;

/// <summary>
/// Inbound DTO for sentiment analysis requests.
/// </summary>
public class SentimentRequest
{
    /// <summary>
    /// The text to analyze for sentiment.
    /// </summary>
    public string? Text { get; set; }
}

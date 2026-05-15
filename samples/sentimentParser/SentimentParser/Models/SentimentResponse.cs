namespace SentimentParser.Models;

/// <summary>
/// Outbound DTO containing the sentiment analysis score.
/// </summary>
public class SentimentResponse
{
    /// <summary>
    /// Sentiment score ranging from -1.0 (very negative) to 1.0 (very positive).
    /// </summary>
    public double Score { get; set; }
}

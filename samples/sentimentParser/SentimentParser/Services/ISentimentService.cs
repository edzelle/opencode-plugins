namespace SentimentParser.Services;

/// <summary>
/// Service interface for analyzing text sentiment.
/// </summary>
public interface ISentimentService
{
    /// <summary>
    /// Analyzes the sentiment of the given text.
    /// </summary>
    /// <param name="text">The text to analyze.</param>
    /// <returns>A sentiment score between -1.0 (very negative) and 1.0 (very positive).</returns>
    /// <exception cref="InvalidOperationException">Thrown when the service is not configured (e.g. missing API key).</exception>
    /// <exception cref="FormatException">Thrown when the response cannot be parsed into a score.</exception>
    /// <exception cref="TaskCanceledException">Thrown when the upstream API call times out.</exception>
    Task<double> AnalyzeAsync(string text);
}

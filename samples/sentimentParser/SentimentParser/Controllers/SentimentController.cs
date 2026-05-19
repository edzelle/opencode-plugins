using System.Net;
using Microsoft.AspNetCore.Mvc;
using SentimentParser.Models;
using SentimentParser.Services;

namespace SentimentParser.Controllers;

/// <summary>
/// REST API controller for sentiment analysis.
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class SentimentController : ControllerBase
{
    private readonly ISentimentService _sentimentService;

    public SentimentController(ISentimentService sentimentService)
    {
        _sentimentService = sentimentService;
    }

    /// <summary>
    /// Analyzes the sentiment of the provided text.
    /// </summary>
    /// <param name="request">The request containing text to analyze.</param>
    /// <returns>200 OK with sentiment score, or appropriate error status.</returns>
    [HttpPost]
    public async Task<IActionResult> Analyze([FromBody] SentimentRequest request)
    {
        if (request is null)
        {
            return BadRequest(new { error = "Request body is required." });
        }

        if (request.Text is null)
        {
            return BadRequest(new { error = "Text is required." });
        }

        try
        {
            var score = await _sentimentService.AnalyzeAsync(request.Text);
            return Ok(new SentimentResponse { Score = score });
        }
        catch (InvalidOperationException)
        {
            return ErrorResult("Service configuration error.", 503);
        }
        catch (TaskCanceledException)
        {
            return ErrorResult("The upstream API timed out.", 504);
        }
        catch (FormatException)
        {
            return ErrorResult("Could not parse the sentiment score from the API response.", 502);
        }
        catch (HttpRequestException ex)
        {
            var statusCode = (int?)(ex.StatusCode ?? HttpStatusCode.InternalServerError);
            return ErrorResult("The upstream API returned an error.", statusCode);
        }
    }

    private static ObjectResult ErrorResult(string message, int? statusCode)
    {
        return new ObjectResult(new { error = message })
        {
            StatusCode = statusCode
        };
    }
}

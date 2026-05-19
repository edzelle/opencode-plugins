using System.Net;
using System.Net.Http;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Moq;
using Moq.Protected;
using SentimentParser.Models;
using SentimentParser.Services;
using Xunit;

namespace SentimentParser.Tests.Services;

public class MistralSentimentServiceTests
{
    private readonly Mock<HttpMessageHandler> _handlerMock;
    private readonly HttpClient _httpClient;
    private readonly MistralOptions _options;
    private readonly MistralSentimentService _service;

    public MistralSentimentServiceTests()
    {
        _handlerMock = new Mock<HttpMessageHandler>(MockBehavior.Strict);
        _httpClient = new HttpClient(_handlerMock.Object);
        _options = new MistralOptions
        {
            ApiKey = "test-api-key",
            Model = "mistral-small-latest",
            Endpoint = "https://api.mistral.ai/v1/chat/completions",
            TimeoutSeconds = 30
        };
        var optionsMock = new Mock<IOptions<MistralOptions>>();
        optionsMock.Setup(o => o.Value).Returns(_options);
        _service = new MistralSentimentService(_httpClient, optionsMock.Object);
    }

    private void SetupMistralResponse(string content, HttpStatusCode statusCode = HttpStatusCode.OK)
    {
        _handlerMock
            .Protected()
            .Setup<Task<HttpResponseMessage>>(
                "SendAsync",
                ItExpr.IsAny<HttpRequestMessage>(),
                ItExpr.IsAny<CancellationToken>())
            .ReturnsAsync(new HttpResponseMessage
            {
                StatusCode = statusCode,
                Content = new StringContent(content)
            });
    }

    [Fact]
    public async Task AnalyzeAsync_ValidJsonScore_ReturnsParsedScore()
    {
        // Arrange
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"0.85\"}}]}";

        SetupMistralResponse(mistralResponse);

        // Act
        var score = await _service.AnalyzeAsync("I am feeling great today!");

        // Assert
        Assert.Equal(0.85, score, precision: 2);
        VerifyRequestContent();
    }

    [Fact]
    public async Task AnalyzeAsync_ResponseWithExtraText_UsesRegexFallback()
    {
        // Arrange
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"The sentiment score is 0.75 which means positive\"}}]}";
        SetupMistralResponse(mistralResponse);

        // Act
        var score = await _service.AnalyzeAsync("Pretty good day");

        // Assert
        Assert.Equal(0.75, score, precision: 2);
    }

    [Fact]
    public async Task AnalyzeAsync_ResponseWithNegativeScore_ParsesCorrectly()
    {
        // Arrange
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"-0.87\"}}]}";
        SetupMistralResponse(mistralResponse);

        // Act
        var score = await _service.AnalyzeAsync("Terrible experience");

        // Assert
        Assert.Equal(-0.87, score, precision: 2);
    }

    [Fact]
    public async Task AnalyzeAsync_ScoreAboveOne_ClampsToOne()
    {
        // Arrange
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"1.5\"}}]}";
        SetupMistralResponse(mistralResponse);

        // Act
        var score = await _service.AnalyzeAsync("Best thing ever!");

        // Assert
        Assert.Equal(1.0, score, precision: 2);
    }

    [Fact]
    public async Task AnalyzeAsync_ScoreBelowNegativeOne_ClampsToNegativeOne()
    {
        // Arrange
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"-2.0\"}}]}";
        SetupMistralResponse(mistralResponse);

        // Act
        var score = await _service.AnalyzeAsync("Worst day of my life");

        // Assert
        Assert.Equal(-1.0, score, precision: 2);
    }

    [Fact]
    public async Task AnalyzeAsync_ScoreAtExactBoundaries_DoesNotClamp()
    {
        // Arrange
        const string response1 = "{\"choices\":[{\"message\":{\"content\":\"1.0\"}}]}";
        const string response2 = "{\"choices\":[{\"message\":{\"content\":\"-1.0\"}}]}";

        // Act & Assert for 1.0
        SetupMistralResponse(response1);
        var score1 = await _service.AnalyzeAsync("Perfect");
        Assert.Equal(1.0, score1, precision: 2);

        // Act & Assert for -1.0
        SetupMistralResponse(response2);
        var score2 = await _service.AnalyzeAsync("Awful");
        Assert.Equal(-1.0, score2, precision: 2);
    }

    [Fact]
    public async Task AnalyzeAsync_ZeroScore_ReturnsZero()
    {
        // Arrange
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"0.0\"}}]}";
        SetupMistralResponse(mistralResponse);

        // Act
        var score = await _service.AnalyzeAsync("It's okay");

        // Assert
        Assert.Equal(0.0, score, precision: 2);
    }

    [Fact]
    public async Task AnalyzeAsync_MissingApiKey_ThrowsInvalidOperationException()
    {
        // Arrange
        _options.ApiKey = "";
        var optionsMock = new Mock<IOptions<MistralOptions>>();
        optionsMock.Setup(o => o.Value).Returns(_options);
        var service = new MistralSentimentService(_httpClient, optionsMock.Object);

        // Act & Assert
        var exception = await Assert.ThrowsAsync<InvalidOperationException>(
            () => service.AnalyzeAsync("test"));
        Assert.Contains("API key", exception.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task AnalyzeAsync_Timeout_ThrowsTaskCanceledException()
    {
        // Arrange
        _handlerMock
            .Protected()
            .Setup<Task<HttpResponseMessage>>(
                "SendAsync",
                ItExpr.IsAny<HttpRequestMessage>(),
                ItExpr.IsAny<CancellationToken>())
            .ThrowsAsync(new TaskCanceledException("The request was canceled due to timeout"));

        // Act & Assert
        await Assert.ThrowsAsync<TaskCanceledException>(
            () => _service.AnalyzeAsync("test"));
    }

    [Fact]
    public async Task AnalyzeAsync_UnparseableResponse_ThrowsFormatException()
    {
        // Arrange
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"I cannot analyze this text\"}}]}";
        SetupMistralResponse(mistralResponse);

        // Act & Assert
        await Assert.ThrowsAsync<FormatException>(
            () => _service.AnalyzeAsync("Some random text"));
    }

    [Fact]
    public async Task AnalyzeAsync_NonJsonResponse_ThrowsFormatException()
    {
        // Arrange
        const string mistralResponse = "This is not JSON at all";
        SetupMistralResponse(mistralResponse);

        // Act & Assert
        await Assert.ThrowsAsync<FormatException>(
            () => _service.AnalyzeAsync("test"));
    }

    [Fact]
    public async Task AnalyzeAsync_EmptyResponse_ThrowsFormatException()
    {
        // Arrange
        SetupMistralResponse("");

        // Act & Assert
        await Assert.ThrowsAsync<FormatException>(
            () => _service.AnalyzeAsync("test"));
    }

    [Fact]
    public async Task AnalyzeAsync_MistralApiError_ThrowsHttpRequestException()
    {
        // Arrange
        SetupMistralResponse("{\"error\":\"rate limit exceeded\"}", HttpStatusCode.TooManyRequests);

        // Act & Assert
        var exception = await Assert.ThrowsAsync<HttpRequestException>(
            () => _service.AnalyzeAsync("test"));
        Assert.Equal(HttpStatusCode.TooManyRequests, exception.StatusCode);
    }

    [Fact]
    public async Task AnalyzeAsync_ConstructsCorrectPrompt()
    {
        // Arrange
        const string userText = "Hello world";
        const string mistralResponse = "{\"choices\":[{\"message\":{\"content\":\"0.5\"}}]}";

        HttpRequestMessage? capturedRequest = null;
        _handlerMock
            .Protected()
            .Setup<Task<HttpResponseMessage>>(
                "SendAsync",
                ItExpr.IsAny<HttpRequestMessage>(),
                ItExpr.IsAny<CancellationToken>())
            .ReturnsAsync((HttpRequestMessage request, CancellationToken _) =>
            {
                capturedRequest = request;
                return new HttpResponseMessage
                {
                    StatusCode = HttpStatusCode.OK,
                    Content = new StringContent(mistralResponse)
                };
            })
            .Verifiable();

        // Act
        await _service.AnalyzeAsync(userText);

        // Assert
        Assert.NotNull(capturedRequest);
        Assert.Equal(HttpMethod.Post, capturedRequest.Method);
        Assert.Equal(_options.Endpoint, capturedRequest.RequestUri?.ToString());

        // Verify the request body contains the expected prompt structure
        var bodyContent = await capturedRequest.Content!.ReadAsStringAsync();
        var bodyJson = JsonDocument.Parse(bodyContent);
        var messages = bodyJson.RootElement.GetProperty("messages").EnumerateArray().ToList();
        Assert.Equal(2, messages.Count);

        var systemMessage = messages[0];
        Assert.Equal("system", systemMessage.GetProperty("role").GetString());
        Assert.Contains("sentiment analysis", systemMessage.GetProperty("content").GetString(), StringComparison.OrdinalIgnoreCase);

        var userMessage = messages[1];
        Assert.Equal("user", userMessage.GetProperty("role").GetString());
        Assert.Contains(userText, userMessage.GetProperty("content").GetString());

        // Verify model
        Assert.Equal(_options.Model, bodyJson.RootElement.GetProperty("model").GetString());

        // Verify auth header
        Assert.True(capturedRequest.Headers.Contains("Authorization"));
    }

    private void VerifyRequestContent()
    {
        _handlerMock.Protected().Verify(
            "SendAsync",
            Times.Once(),
            ItExpr.IsAny<HttpRequestMessage>(),
            ItExpr.IsAny<CancellationToken>());
    }
}

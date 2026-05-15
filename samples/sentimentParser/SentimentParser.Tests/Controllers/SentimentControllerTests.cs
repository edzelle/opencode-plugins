using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;
using SentimentParser.Controllers;
using SentimentParser.Models;
using SentimentParser.Services;
using Xunit;

namespace SentimentParser.Tests.Controllers;

public class SentimentControllerTests
{
    private readonly Mock<ISentimentService> _serviceMock;
    private readonly SentimentController _controller;

    public SentimentControllerTests()
    {
        _serviceMock = new Mock<ISentimentService>();
        _controller = new SentimentController(_serviceMock.Object)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext()
            }
        };
    }

    [Fact]
    public async Task Analyze_ValidText_ReturnsOkWithScore()
    {
        // Arrange
        const string text = "This product is absolutely wonderful! I love it.";
        const double expectedScore = 0.92;
        _serviceMock
            .Setup(s => s.AnalyzeAsync(text))
            .ReturnsAsync(expectedScore);
        var request = new SentimentRequest { Text = text };

        // Act
        var result = await _controller.Analyze(request);

        // Assert
        var okResult = Assert.IsType<OkObjectResult>(result);
        var response = Assert.IsType<SentimentResponse>(okResult.Value);
        Assert.Equal(expectedScore, response.Score, precision: 2);
        _serviceMock.Verify(s => s.AnalyzeAsync(text), Times.Once);
    }

    [Fact]
    public async Task Analyze_NullText_ReturnsBadRequest()
    {
        // Arrange
        var request = new SentimentRequest { Text = null };

        // Act
        var result = await _controller.Analyze(request);

        // Assert
        var badRequestResult = Assert.IsType<BadRequestObjectResult>(result);
        Assert.NotNull(badRequestResult.Value);
        _serviceMock.Verify(s => s.AnalyzeAsync(It.IsAny<string>()), Times.Never);
    }

    [Fact]
    public async Task Analyze_NullRequest_ReturnsBadRequest()
    {
        // Act
        var result = await _controller.Analyze(null!);

        // Assert
        var badRequestResult = Assert.IsType<BadRequestObjectResult>(result);
        Assert.NotNull(badRequestResult.Value);
        _serviceMock.Verify(s => s.AnalyzeAsync(It.IsAny<string>()), Times.Never);
    }

    [Fact]
    public async Task Analyze_EmptyText_ProcessesNormally()
    {
        // Arrange
        const string emptyText = "";
        const double expectedScore = 0.0;
        _serviceMock
            .Setup(s => s.AnalyzeAsync(emptyText))
            .ReturnsAsync(expectedScore);
        var request = new SentimentRequest { Text = emptyText };

        // Act
        var result = await _controller.Analyze(request);

        // Assert
        var okResult = Assert.IsType<OkObjectResult>(result);
        var response = Assert.IsType<SentimentResponse>(okResult.Value);
        Assert.Equal(expectedScore, response.Score, precision: 2);
        _serviceMock.Verify(s => s.AnalyzeAsync(emptyText), Times.Once);
    }

    [Fact]
    public async Task Analyze_ServiceThrowsInvalidOperation_ReturnsServiceUnavailable()
    {
        // Arrange
        const string text = "test";
        _serviceMock
            .Setup(s => s.AnalyzeAsync(text))
            .ThrowsAsync(new InvalidOperationException("API key not configured"));
        var request = new SentimentRequest { Text = text };

        // Act
        var result = await _controller.Analyze(request);

        // Assert
        var statusCodeResult = Assert.IsType<ObjectResult>(result);
        Assert.Equal(503, statusCodeResult.StatusCode);
    }

    [Fact]
    public async Task Analyze_ServiceThrowsTaskCanceled_ReturnsGatewayTimeout()
    {
        // Arrange
        const string text = "test";
        _serviceMock
            .Setup(s => s.AnalyzeAsync(text))
            .ThrowsAsync(new TaskCanceledException("Request timed out"));
        var request = new SentimentRequest { Text = text };

        // Act
        var result = await _controller.Analyze(request);

        // Assert
        var statusCodeResult = Assert.IsType<ObjectResult>(result);
        Assert.Equal(504, statusCodeResult.StatusCode);
    }

    [Fact]
    public async Task Analyze_ServiceThrowsFormatException_ReturnsBadGateway()
    {
        // Arrange
        const string text = "test";
        _serviceMock
            .Setup(s => s.AnalyzeAsync(text))
            .ThrowsAsync(new FormatException("Cannot parse score"));
        var request = new SentimentRequest { Text = text };

        // Act
        var result = await _controller.Analyze(request);

        // Assert
        var statusCodeResult = Assert.IsType<ObjectResult>(result);
        Assert.Equal(502, statusCodeResult.StatusCode);
    }

    [Fact]
    public async Task Analyze_ServiceThrowsHttpRequestException_ForwardsStatusCode()
    {
        // Arrange
        const string text = "test";
        _serviceMock
            .Setup(s => s.AnalyzeAsync(text))
            .ThrowsAsync(new HttpRequestException("Rate limited", null, HttpStatusCode.TooManyRequests));
        var request = new SentimentRequest { Text = text };

        // Act
        var result = await _controller.Analyze(request);

        // Assert
        var statusCodeResult = Assert.IsType<ObjectResult>(result);
        Assert.Equal(429, statusCodeResult.StatusCode);
    }
}

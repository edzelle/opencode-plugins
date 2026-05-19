using Microsoft.AspNetCore.Components;
using SentimentParser.Models;
using SentimentParser.Services;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddRazorPages();
builder.Services.AddServerSideBlazor();
builder.Services.AddControllers();

// Configure Mistral options
builder.Services.Configure<MistralOptions>(
    builder.Configuration.GetSection(MistralOptions.SectionName));

// Allow MISTRAL_API_KEY env var to override the configured API key
if (string.IsNullOrEmpty(builder.Configuration["Mistral:ApiKey"]))
{
    var envKey = Environment.GetEnvironmentVariable("MISTRAL_API_KEY");
    if (!string.IsNullOrEmpty(envKey))
    {
        builder.Configuration["Mistral:ApiKey"] = envKey;
    }
}

// Register the sentiment service
builder.Services.AddHttpClient<ISentimentService, MistralSentimentService>();

// Register HttpClient for Blazor components to call the local API
builder.Services.AddScoped(sp =>
{
    var navigationManager = sp.GetRequiredService<NavigationManager>();
    return new HttpClient { BaseAddress = new Uri(navigationManager.BaseUri) };
});

var app = builder.Build();

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error");
}

app.UseStaticFiles();
app.UseRouting();

app.MapRazorPages();
app.MapBlazorHub();
app.MapControllers();
app.MapFallbackToPage("/_Host");

app.Run();

using Crib.Api.Endpoints;
using Crib.Api.Options;
using Crib.Api.Services;

LoadDotEnv();

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod());
});

builder.Services.Configure<SarvamOptions>(options =>
{
    builder.Configuration.GetSection(SarvamOptions.SectionName).Bind(options);

    // Allow clean flat env vars (from .env or Render/Koyeb dashboard)
    options.ApiKey = Environment.GetEnvironmentVariable("SARVAM_API_KEY") ?? options.ApiKey;
    options.BaseUrl = Environment.GetEnvironmentVariable("SARVAM_BASE_URL") ?? options.BaseUrl;
    options.SttModel = Environment.GetEnvironmentVariable("SARVAM_STT_MODEL") ?? options.SttModel;
    options.TranslateModel = Environment.GetEnvironmentVariable("SARVAM_TRANSLATE_MODEL") ?? options.TranslateModel;
    options.LlmModel = Environment.GetEnvironmentVariable("SARVAM_LLM_MODEL") ?? options.LlmModel;
    options.PrismModel = Environment.GetEnvironmentVariable("SARVAM_PRISM_MODEL") ?? options.PrismModel;
});

builder.Services.AddSingleton<FeedRankerService>();
builder.Services.AddHttpClient<ISarvamClient, SarvamClient>((sp, client) =>
{
    var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<SarvamOptions>>().Value;
    client.BaseAddress = new Uri(opts.BaseUrl);
    client.Timeout = TimeSpan.FromSeconds(60);
});

var app = builder.Build();

app.UseCors();

app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (SarvamApiException ex)
    {
        context.Response.StatusCode = ex.StatusCode >= 400 && ex.StatusCode < 600 ? ex.StatusCode : 502;
        await context.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
    catch (InvalidOperationException ex)
    {
        context.Response.StatusCode = 500;
        await context.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
});

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapAiEndpoints();

app.Run();

static void LoadDotEnv()
{
    var dir = new DirectoryInfo(Directory.GetCurrentDirectory());
    while (dir is not null)
    {
        var envFile = Path.Combine(dir.FullName, ".env");
        if (File.Exists(envFile))
        {
            foreach (var rawLine in File.ReadAllLines(envFile))
            {
                var line = rawLine.Trim();
                if (string.IsNullOrEmpty(line) || line.StartsWith('#'))
                {
                    continue;
                }

                var sep = line.IndexOf('=');
                if (sep <= 0)
                {
                    continue;
                }

                var key = line[..sep].Trim();
                var value = line[(sep + 1)..].Trim().Trim('"');

                if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)) && !string.IsNullOrEmpty(value))
                {
                    Environment.SetEnvironmentVariable(key, value);
                }
            }
            break;
        }
        dir = dir.Parent;
    }
}

using System.Threading.RateLimiting;
using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<SarvamOptions>(options =>
{
    builder.Configuration.GetSection(SarvamOptions.SectionName).Bind(options);

    // Allow clean flat names, from env vars (Render/Koyeb dashboard) or "dotnet user-secrets" locally
    options.ApiKey = builder.Configuration["SARVAM_API_KEY"] ?? options.ApiKey;
    options.BaseUrl = builder.Configuration["SARVAM_BASE_URL"] ?? options.BaseUrl;
    options.SttModel = builder.Configuration["SARVAM_STT_MODEL"] ?? options.SttModel;
    options.TranslateModel = builder.Configuration["SARVAM_TRANSLATE_MODEL"] ?? options.TranslateModel;
    options.TranslateFallbackModel = builder.Configuration["SARVAM_TRANSLATE_FALLBACK_MODEL"] ?? options.TranslateFallbackModel;
    options.LlmModel = builder.Configuration["SARVAM_LLM_MODEL"] ?? options.LlmModel;
    options.PrismModel = builder.Configuration["SARVAM_PRISM_MODEL"] ?? options.PrismModel;
    options.EmbeddingModel = builder.Configuration["SARVAM_EMBEDDING_MODEL"] ?? options.EmbeddingModel;
});

builder.Services.AddSingleton<FeedRankerService>();
builder.Services.AddScoped<RoomSearchService>();
builder.Services.AddHttpClient<ISarvamClient, SarvamClient>((sp, client) =>
{
    var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<SarvamOptions>>().Value;
    client.BaseAddress = new Uri(opts.BaseUrl);
    client.Timeout = TimeSpan.FromSeconds(60);
});


builder.Services.AddControllers();

// Database: EF Core talks to the Postgres database inside your Supabase project.
builder.Services.AddDbContext<CribDbContext>(options =>
    options.UseNpgsql(
        builder.Configuration.GetConnectionString("Db"),
        npgsql => npgsql.MigrationsHistoryTable("__EFMigrationsHistory", CribDbContext.Schema)));

// Auth: accept the access token that Supabase gives the browser at sign-in.
builder.Services.AddAuthentication()
    .AddSupabaseJwtBearer(builder.Configuration.GetSection("Supabase"));
builder.Services.AddAuthorization();

// CORS: the React app runs on a different address, so the browser needs permission to call this API.
var allowedOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
    ?? ["http://localhost:5173", "http://localhost:3000"];
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod()));

builder.Services.AddScoped<ProfileService>();

// Voice notes: audio links from Supabase Storage, transcripts made in the background.
builder.Services.AddHttpClient<SupabaseStorage>(client => client.Timeout = TimeSpan.FromSeconds(60));
builder.Services.AddScoped<Pictures>();
builder.Services.AddSingleton<TranscriptQueue>();
builder.Services.AddHostedService<NoteTranscriber>();
builder.Services.AddSingleton<CallClipQueue>();
builder.Services.AddHostedService<CallClipWorker>();
builder.Services.AddScoped<AudioCutter>();
builder.Services.AddScoped<IStickerDetectionService, StickerDetectionService>();
builder.Services.AddHostedService<StickerDetectionWorker>();

// Audio calls run on LiveKit. It is only asked who is on a call, so a slow answer is not worth waiting for.
builder.Services.AddMemoryCache();
builder.Services.AddHttpClient<Calls>(client => client.Timeout = TimeSpan.FromSeconds(8));

// Each note and translation costs storage or Sarvam credits, so one person cannot send them endlessly.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, ct) =>
        await context.HttpContext.Response.WriteAsJsonAsync(new { message = "That's a lot at once. Wait a minute and try again." }, ct);
    options.AddPolicy("notes", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.GetSupabaseUserId(),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) }));
});

var app = builder.Build();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapControllers();
// Exception handling middleware
app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (SarvamApiException ex)
    {
        context.Response.StatusCode =
            ex.StatusCode >= 400 && ex.StatusCode < 600
                ? ex.StatusCode
                : 502;

        await context.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
    catch (StorageException ex)
    {
        // The details are for our logs, not for whoever is using the app.
        app.Logger.LogError(ex, "Supabase Storage failed.");
        context.Response.StatusCode = 503;
        await context.Response.WriteAsJsonAsync(new { message = "Voice notes and pictures are not available right now." });
    }
    catch (CallsException ex)
    {
        app.Logger.LogError(ex, "Calls failed.");
        context.Response.StatusCode = 503;
        await context.Response.WriteAsJsonAsync(new { message = "Calls are not available right now." });
    }
    catch (InvalidOperationException ex)
    {
        context.Response.StatusCode = 500;
        await context.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
});


app.Run();

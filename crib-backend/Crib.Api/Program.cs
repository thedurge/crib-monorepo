using Crib.Api.Data;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.EntityFrameworkCore;
using Supabase.AspNetCore.Authentication;

var builder = WebApplication.CreateBuilder(args);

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
    ?? ["http://localhost:5173"];
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod()));

builder.Services.AddScoped<ProfileService>();

var app = builder.Build();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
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
    catch (InvalidOperationException ex)
    {
        context.Response.StatusCode = 500;
        await context.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
});


app.Run();

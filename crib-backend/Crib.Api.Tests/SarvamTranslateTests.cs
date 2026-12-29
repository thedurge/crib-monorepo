using System.Net;
using System.Text.Json;
using Crib.Api.Models;
using Crib.Api.Services;
using Microsoft.Extensions.Options;

namespace Crib.Api.Tests;

// Nothing here reaches Sarvam: a fake answers instead, and keeps what we sent.
public class SarvamTranslateTests
{
    private readonly FakeSarvam _fake = new();
    private readonly SarvamClient _client;

    public SarvamTranslateTests() => _client = new SarvamClient(
        new HttpClient(_fake) { BaseAddress = new Uri("https://sarvam.test") },
        Options.Create(new SarvamOptions { ApiKey = "test" }));

    [Theory]
    [InlineData("hi-IN", "ta-IN")]
    [InlineData("ta-IN", "en-IN")]
    [InlineData(null, "od-IN")]
    public async Task Mayura_is_used_when_it_knows_both_languages(string? source, string target)
    {
        await _client.TranslateAsync(new TranslateRequest("hello", source, target));

        var sent = Assert.Single(_fake.Sent);
        Assert.Equal("mayura:v1", sent.Text("model"));
        Assert.Equal("modern-colloquial", sent.Text("mode"));
        Assert.Equal(source ?? "auto", sent.Text("source_language_code"));
    }

    [Theory]
    [InlineData("hi-IN", "ur-IN")]
    [InlineData("ne-IN", "en-IN")]
    [InlineData("sat-IN", "sa-IN")]
    public async Task Sarvam_translate_is_used_when_mayura_is_missing_either_language(string source, string target)
    {
        await _client.TranslateAsync(new TranslateRequest("hello", source, target));

        var sent = Assert.Single(_fake.Sent);
        Assert.Equal("sarvam-translate:v1", sent.Text("model"));
        Assert.Equal("formal", sent.Text("mode"));
        Assert.Null(sent.Text("output_script"));
    }

    [Fact]
    public async Task Mayura_writes_english_letters_itself()
    {
        await _client.TranslateAsync(new TranslateRequest("hello", "hi-IN", "ta-IN", OutputScript: "roman"));

        Assert.Equal("roman", Assert.Single(_fake.Sent).Text("output_script"));
    }

    [Fact]
    public async Task English_letters_from_a_rarer_language_take_a_second_step()
    {
        var result = await _client.TranslateAsync(new TranslateRequest("hello", "ur-IN", "ta-IN", OutputScript: "roman"));

        Assert.Equal(["/translate", "/transliterate"], _fake.Sent.Select(s => s.Path));
        Assert.Null(_fake.Sent[0].Text("output_script"));
        Assert.Equal("ta-IN", _fake.Sent[1].Text("source_language_code"));
        Assert.Equal("in english letters", result.TranslatedText);
    }

    [Fact]
    public async Task Words_keep_their_own_script_when_there_are_no_english_letters()
    {
        Assert.Equal("سلام", await _client.RomanizeAsync("سلام", "ur-IN"));
        Assert.Empty(_fake.Sent);

        Assert.Equal("in english letters", await _client.RomanizeAsync("नमस्ते", "hi-IN"));
    }

    [Theory]
    [InlineData("en-IN", true)]
    [InlineData("ta-Latn-IN", true)]
    [InlineData("mai-IN", true)]
    [InlineData("en-Latn-IN", false)]
    [InlineData("ur-Latn-IN", false)]
    [InlineData("fr-FR", false)]
    public void Only_languages_we_can_write_are_accepted(string choice, bool expected) =>
        Assert.Equal(expected, SarvamLanguages.TryParseChoice(choice, out _, out _));

    [Fact]
    public void There_are_23_languages() => Assert.Equal(23, new[]
    {
        "en", "hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "ml", "od", "pa",
        "as", "mai", "sat", "ks", "ne", "sd", "doi", "kok", "mni", "brx", "sa",
    }.Count(code => SarvamLanguages.TryParseChoice($"{code}-IN", out _, out _)));

    private sealed record Call(string Path, JsonElement Body)
    {
        public string? Text(string name) => Body.TryGetProperty(name, out var value) ? value.GetString() : null;
    }

    private sealed class FakeSarvam : HttpMessageHandler
    {
        public List<Call> Sent { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = await request.Content!.ReadAsStringAsync(ct);
            Sent.Add(new Call(request.RequestUri!.AbsolutePath, JsonDocument.Parse(body).RootElement));
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"translated_text":"translated","transliterated_text":"in english letters"}"""),
            };
        }
    }
}

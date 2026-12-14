using dotnet_rest;

var builder = WebApplication.CreateBuilder(args);

// Register HttpClient + BitbybitClient for DI
builder.Services.AddHttpClient<BitbybitClient>();
builder.Services.AddHttpClient(ResultFiles.ClientName).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });

var app = builder.Build();

// Backend endpoint — calls bitbybit API with server-side API key
app.MapPost("/api/generate", async (BitbybitClient client) =>
{
    try
    {
        var result = await client.CreateDragonCupAsync();
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
});

// Batch generation — creates 3 dragon cup variations in parallel
app.MapPost("/api/generate-batch", async (BitbybitClient client) =>
{
    try
    {
        var result = await client.CreateDragonCupBatchAsync();
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
});

// Fetch result for an existing task
app.MapGet("/api/task/{id}", async (string id, BitbybitClient client) =>
{
    try
    {
        var result = await client.GetTaskResultAsync(id);
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
});

// Pipeline: translate → union → fillet
app.MapPost("/api/pipeline/translate-union-fillet", async (BitbybitClient client) =>
{
    try
    {
        var result = await client.RunTranslateUnionFilletPipelineAsync();
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
});

// Pipeline: map cylinders at positions
app.MapPost("/api/pipeline/map-cylinders", async (BitbybitClient client) =>
{
    try
    {
        var result = await client.RunMapCylindersPipelineAsync();
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
});

// Pipeline: map spheres at different radii
app.MapPost("/api/pipeline/map-spheres", async (BitbybitClient client) =>
{
    try
    {
        var result = await client.RunMapSpheresPipelineAsync();
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
});

// Pipeline: choice conditional
app.MapPost("/api/pipeline/choice", async (BitbybitClient client) =>
{
    try
    {
        var result = await client.RunChoicePipelineAsync();
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
});

// Pipeline: file input (upload STEP → fillet)
app.MapPost("/api/pipeline/file-input", async (IFormFile file, BitbybitClient client) =>
{
    try
    {
        using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        var fileId = await client.UploadFileAsync(ms.ToArray(), file.FileName);
        var result = await client.RunFileInputPipelineAsync(fileId);
        return Results.Ok(result);
    }
    catch (Exception e)
    {
        return Results.Json(new { error = e.Message }, statusCode: 500);
    }
}).DisableAntiforgery();

// Proxy download - fetches a CAD Cloud result file through the backend so GLTFLoader can read it without CORS; only the storage hosts CAD Cloud writes results to are fetched
app.MapGet("/api/proxy-download", async (string? url, IHttpClientFactory httpFactory, HttpContext context) =>
{
    if (string.IsNullOrEmpty(url) || !ResultFiles.IsStorageUrl(url))
        return Results.Json(new { error = "url must be the https URL of a CAD Cloud result file" }, statusCode: 400);

    try
    {
        var httpClient = httpFactory.CreateClient(ResultFiles.ClientName);
        var response = await httpClient.GetAsync(new Uri(url));
        if (!response.IsSuccessStatusCode)
            return Results.Json(new { error = $"Upstream error: {(int)response.StatusCode}" }, statusCode: 502);

        var bytes = await response.Content.ReadAsByteArrayAsync();
        context.Response.Headers.XContentTypeOptions = "nosniff";
        return Results.File(bytes, "application/octet-stream");
    }
    catch (HttpRequestException)
    {
        return Results.Json(new { error = "The file could not be fetched" }, statusCode: 502);
    }
});

app.Run();

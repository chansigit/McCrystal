using System.IO.Compression;
using System.Net;
using System.Net.WebSockets;
using Crystal.Web;
using Microsoft.AspNetCore.ResponseCompression;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:5080");
// An open game page would otherwise hold a stop up for the default 30 seconds.
builder.Services.Configure<HostOptions>(options => options.ShutdownTimeout = TimeSpan.FromSeconds(3));

// --server host:port, or MCCRYSTAL_GAME_SERVER, picks which pack's server to relay to.
{
    var selection = args.SkipWhile(a => a != "--server").Skip(1).FirstOrDefault()
        ?? Environment.GetEnvironmentVariable("MCCRYSTAL_GAME_SERVER");
    if (!string.IsNullOrWhiteSpace(selection))
    {
        var parts = selection.Split(':');
        if (parts.Length == 2 && int.TryParse(parts[1], out int port))
            Crystal.Web.GameSession.GameServer = (parts[0], port);
        else if (int.TryParse(selection, out int only))
            Crystal.Web.GameSession.GameServer = ("127.0.0.1", only);
    }
}
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
var root = Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, ".."));
// The client has to draw the same maps the server is running, or every coordinate the
// server sends lands on different terrain -- silently, because both sets are valid maps
// with the same names. --pack reads the location out of the same manifest the server was
// started with, so the two halves cannot drift apart by forgetting a flag; --maps still
// overrides it for a one-off.
var packPath = args.SkipWhile(a => a != "--pack").Skip(1).FirstOrDefault()
    ?? Environment.GetEnvironmentVariable("MCCRYSTAL_PACK");
var mapRoot = args.SkipWhile(a => a != "--maps").Skip(1).FirstOrDefault()
    ?? Environment.GetEnvironmentVariable("MCCRYSTAL_MAP_ROOT");
string? railway = null, envir = null; // the pack's Envir/Railway.txt, and Envir itself
if (!string.IsNullOrWhiteSpace(packPath))
{
    try
    {
        var pack = Server.ContentPacks.ContentPack.Load(packPath);
        if (string.IsNullOrWhiteSpace(mapRoot)) mapRoot = pack.MapPath;
        envir = Path.GetFullPath(pack.EnvirPath);
        railway = Path.Combine(envir, "Railway.txt");
    }
    catch (Exception e) when (e is IOException or UnauthorizedAccessException or YamlDotNet.Core.YamlException)
    {
        Console.Error.WriteLine($"Could not read pack {packPath}: {e.Message}");
        Environment.Exit(1);
    }
}
builder.Services.AddSingleton(new GameAssets(Path.Combine(root, "Build/Client/Debug"),
    string.IsNullOrWhiteSpace(mapRoot) ? null : Path.GetFullPath(mapRoot)));
// A map is up to 27 MB of JSON and shrinks some twentyfold: ten seconds or more saved on a line
// across the world. Fastest, because on this machine the time spent compressing is all there is.
builder.Services.AddResponseCompression(options =>
{
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});
builder.Services.Configure<BrotliCompressionProviderOptions>(options => options.Level = CompressionLevel.Fastest);
builder.Services.Configure<GzipCompressionProviderOptions>(options => options.Level = CompressionLevel.Fastest);
var app = builder.Build();
Packet.IsServer = false;
app.Use(async (context, next) =>
{
    if (context.Connection.RemoteIpAddress is not { } ip || !IPAddress.IsLoopback(ip) ||
        context.Request.Host.Host is not ("127.0.0.1" or "localhost"))
    {
        context.Response.StatusCode = 403;
        return;
    }
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    context.Response.Headers["Content-Security-Policy"] = "frame-ancestors 'none'";
    await next();
});
app.UseResponseCompression();
app.UseDefaultFiles();
// The bundle and the page that loads it are rebuilt constantly and share one filename, so
// without this the browser keeps running whichever build it happened to cache and the fix
// you just made appears not to have worked. no-cache still revalidates rather than
// refetching, so a cold reload costs one 304.
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = context =>
        context.Context.Response.Headers.CacheControl = "no-cache, must-revalidate"
});
app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(15) });
app.MapGet("/health", () => Results.Ok(new { status = "ready",
    server = $"{Crystal.Web.GameSession.GameServer.Host}:{Crystal.Web.GameSession.GameServer.Port}",
    maps = mapRoot ?? "(client)" }));
app.MapGet("/assets/sound", (int id, GameAssets assets) => assets.Sound(id) is { } path
    ? Results.File(path, "audio/wav", enableRangeProcessing: true) : Results.NotFound());
app.MapGet("/assets/frame", (string library, int index, GameAssets assets) =>
{
    try
    {
        var frame = assets.Frame(library, index);
        return frame is null ? Results.NotFound() : Results.File(frame.Png, frame.ContentType);
    }
    catch (Exception e) when (e is ArgumentException or IOException) { return Results.NotFound(); }
});
app.MapGet("/assets/library", (string library, GameAssets assets) =>
{
    try { return Results.Json(assets.Manifest(library)); }
    catch (Exception e) when (e is ArgumentException or IOException) { return Results.NotFound(); }
});
app.MapGet("/assets/map", (string name, GameAssets assets) =>
{
    try { return Results.Json(assets.Map(name)); }
    catch (Exception e) when (e is ArgumentException or IOException) { return Results.NotFound(); }
});
app.MapGet("/assets/mapart", (string name, GameAssets assets) =>
    assets.MapArt(name) is { } path ? Results.File(path, "image/webp") : Results.NotFound());
app.MapGet("/assets/railway", () => File.Exists(railway) ? Results.File(railway, "text/plain; charset=utf-8") : Results.NotFound());
foreach (var (name, file) in new[] { ("herbal", "Herbal.txt"), ("herbs", "Herbs.txt"), ("searoutes", "SeaRoutes.txt"), ("ramparts", "Ramparts.txt") })
    app.MapGet($"/assets/{name}", () => envir != null && File.Exists(Path.Combine(envir, file))
        ? Results.File(Path.Combine(envir, file), "text/plain; charset=utf-8") : Results.NotFound());
app.Map("/game", async context =>
{
    var origin = context.Request.Headers.Origin.ToString();
    if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri) || uri.Scheme != "http" ||
        uri.Authority != context.Request.Host.Value || !context.WebSockets.IsWebSocketRequest)
    {
        context.Response.StatusCode = 403;
        return;
    }
    using var socket = await context.WebSockets.AcceptWebSocketAsync();
    using var ending = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted, app.Lifetime.ApplicationStopping);
    await GameSession.Run(socket, Path.Combine(root, "Build/Client/Debug/Client.dll"), ending.Token);
});
app.Run();

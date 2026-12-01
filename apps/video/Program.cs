using System;
using System.Linq;
using System.Windows;

namespace Karaoke.Stage;

internal static class Program
{
    [STAThread]
    private static int Main(string[] arguments)
    {
        var stageUrl = new Uri("https://karaoke.freekbos.de/stage-display");
        var local = Array.IndexOf(arguments, "--stage-url");
        if (local >= 0)
        {
            if (local + 1 >= arguments.Length ||
                !Uri.TryCreate(arguments[local + 1], UriKind.Absolute, out var address) ||
                !address.IsLoopback || address.Scheme is not ("http" or "https") ||
                address.AbsolutePath != "/stage-display" || address.Query.Length > 0 || address.Fragment.Length > 0 || address.UserInfo.Length > 0)
                return 2;
            stageUrl = address;
        }
        return new Application().Run(new StageWindow(stageUrl, arguments.Contains("--sign-in")));
    }
}

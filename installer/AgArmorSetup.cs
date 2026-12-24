// AgArmor — Unified Control Center & Setup for Antigravity (Windows 10/11, .NET Framework 4.8, C# 5)
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;

namespace AgArmorApp
{
    public class AppOptions
    {
        public string InstallDir;
        public bool AutostartProxy;
        public bool FreezeUpdates;
        public bool ShowBadge;
        public bool DarkTheme;
        public string ThemeBg;
        public bool ComfortaaFont;
        public bool SafeStepsAnalogue;
        public bool ProxyOnly;
        public bool LaunchAndVerify;
        public int ProxyPort;
        public string UpstreamProxy;
    }

    public static class Program
    {
        public const string AppVersion = "2.4.8";
        public const string RepoUrl = "https://github.com/BlackPure/AgArmor";
        public const string PayloadResource = "AgArmor.payload.zip";
        public const string AgPatchResource = "AgArmor.agpatch.exe";
        public const string AvatarResource = "AgArmor.avatar.png";
        public const string FontRegularRes = "AgArmor.font.regular.ttf";
        public const string FontSemiBoldRes = "AgArmor.font.semibold.ttf";
        public const string FontBoldRes = "AgArmor.font.bold.ttf";

        [STAThread]
        public static int Main(string[] args)
        {
            string previewOut = null;
            string forcedLang = null;
            string forcedTheme = null;
            int startTab = 0;
            int expandHint = -1;
            bool expandNet = false;
            bool selfCheck = false;
            try
            {
                for (int i = 0; i < args.Length; i++)
                {
                    string a = args[i] ?? "";
                    if (a == "--self-check") selfCheck = true;
                    else if (a == "--render-preview" && i + 1 < args.Length) { previewOut = args[++i]; }
                    else if (a.StartsWith("--render-preview=")) { previewOut = a.Substring("--render-preview=".Length); }
                    else if (a == "--preview-out" && i + 1 < args.Length) { previewOut = args[++i]; }
                    else if (a.StartsWith("--preview-out=")) { previewOut = a.Substring("--preview-out=".Length); }
                    else if (a.StartsWith("--lang=")) { forcedLang = a.Substring("--lang=".Length).ToLowerInvariant(); }
                    else if (a.StartsWith("--theme=")) { forcedTheme = a.Substring("--theme=".Length).ToLowerInvariant(); }
                    else if (a == "--tab=log" || a == "--tab=activity") { startTab = 1; }
                    else if (a.StartsWith("--expand-hint=")) { int.TryParse(a.Substring("--expand-hint=".Length), out expandHint); }
                    else if (a == "--expand-net") { expandNet = true; }
                }

                if (selfCheck) return RunSelfCheck();

                Theme.InitFonts();

                Application app = new Application();
                app.ShutdownMode = ShutdownMode.OnMainWindowClose;

                bool startRu = forcedLang != null
                    ? (forcedLang == "ru")
                    : CultureInfo.CurrentUICulture.TwoLetterISOLanguageName.Equals("ru", StringComparison.OrdinalIgnoreCase);

                MainWindow win = new MainWindow(startRu, previewOut != null, startTab, expandHint, forcedTheme, expandNet);
                app.MainWindow = win;

                if (previewOut != null)
                {
                    win.SchedulePreviewCapture(previewOut);
                    app.Run(win);
                    return 0;
                }

                app.Run(win);
                return 0;
            }
            catch (Exception ex)
            {
                try
                {
                    if (previewOut != null || selfCheck) Console.Error.WriteLine(ex.ToString());
                    else MessageBox.Show("AgArmor failed to start:\n\n" + ex.Message, "AgArmor", MessageBoxButton.OK, MessageBoxImage.Error);
                }
                catch { }
                return 1;
            }
        }

        private static int RunSelfCheck()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream ps = asm.GetManifestResourceStream(PayloadResource))
            using (Stream ap = asm.GetManifestResourceStream(AgPatchResource))
            using (Stream av = asm.GetManifestResourceStream(AvatarResource))
            using (Stream fr = asm.GetManifestResourceStream(FontRegularRes))
            using (Stream fb = asm.GetManifestResourceStream(FontBoldRes))
            {
                if (ps == null || ps.Length < 10000) { Console.Error.WriteLine("MISSING_PAYLOAD"); return 2; }
                if (ap == null || ap.Length < 10000) { Console.Error.WriteLine("MISSING_AGPATCH"); return 7; }
                if (av == null || av.Length < 1000) { Console.Error.WriteLine("MISSING_AVATAR"); return 3; }
                if (fr == null || fr.Length < 10000 || fb == null || fb.Length < 10000) { Console.Error.WriteLine("MISSING_FONTS"); return 6; }
            }

            Theme.InitFonts();

            string tmp = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "agarmor-check-" + Guid.NewGuid().ToString("N").Substring(0, 8));
            try
            {
                CoreEngine.ExtractPayload(tmp, delegate(string m) { });
                if (!File.Exists(System.IO.Path.Combine(tmp, "bin", "agarmor.mjs")))
                {
                    Console.Error.WriteLine("MISSING_CLI_AFTER_EXTRACT");
                    return 4;
                }
                if (!File.Exists(System.IO.Path.Combine(tmp, "tools", "agpatch.exe")))
                {
                    Console.Error.WriteLine("MISSING_AGPATCH_AFTER_EXTRACT");
                    return 8;
                }
                // v2.4.2 release gate: the embedded payload must contain the wording hardening
                // and maintenance frame, otherwise an old/stale payload was packaged by mistake.
                string tameTxt = File.ReadAllText(System.IO.Path.Combine(tmp, "src", "layers", "tame.mjs"), Encoding.UTF8);
                string homeTxt = File.ReadAllText(System.IO.Path.Combine(tmp, "assets", "frames", "home.txt"), Encoding.UTF8);
                string framesTxt = File.ReadAllText(System.IO.Path.Combine(tmp, "src", "layers", "frames.mjs"), Encoding.UTF8);
                if (!tameTxt.Contains("штатная установка слоя интеграции")
                    || !homeTxt.Contains("Use its existing install, verify and test commands")
    || !framesTxt.Contains("=== PROJECT CONTEXT ===")
    || !framesTxt.Contains("=== OFFLINE FIXTURE CONTEXT ==="))
                {
                    Console.Error.WriteLine("MISSING_RELEASE_HARDENING");
                    return 14;
                }
                AppOptions opts = new AppOptions();
                opts.InstallDir = tmp;
                opts.AutostartProxy = true;
                opts.FreezeUpdates = false;
                opts.ShowBadge = true;
                opts.DarkTheme = true;
                opts.ThemeBg = "#f7f7f4";
                opts.ComfortaaFont = true;
                opts.SafeStepsAnalogue = false;
                opts.ProxyOnly = false;
                opts.LaunchAndVerify = false;
                opts.ProxyPort = 50222;
                opts.UpstreamProxy = "http://127.0.0.1:7897";
                CoreEngine.ApplyConfig(tmp, opts);

                string cfgJson = File.ReadAllText(System.IO.Path.Combine(tmp, "agarmor.config.json"), Encoding.UTF8);
                if (!cfgJson.Contains("50222") || !cfgJson.Contains("7897") || !cfgJson.Contains("#f7f7f4")
                    || !cfgJson.Contains("\"disableNative\": false") || !cfgJson.Contains("\"analogue\": false"))
                {
                    Console.Error.WriteLine("CONFIG_PATCH_MISMATCH");
                    return 5;
                }
                opts.SafeStepsAnalogue = true;
                CoreEngine.ApplyConfig(tmp, opts);
                string cfgStepsOn = File.ReadAllText(System.IO.Path.Combine(tmp, "agarmor.config.json"), Encoding.UTF8);
                if (!cfgStepsOn.Contains("\"disableNative\": true") || !cfgStepsOn.Contains("\"analogue\": true"))
                {
                    Console.Error.WriteLine("STEPS_TOGGLE_MISMATCH");
                    return 6;
                }
                opts.SafeStepsAnalogue = false;

                opts.ThemeBg = "#0b1020";
                CoreEngine.ApplyConfig(tmp, opts);
                string cfgDark = File.ReadAllText(System.IO.Path.Combine(tmp, "agarmor.config.json"), Encoding.UTF8);
                bool readEn;
                string readBg;
                CoreEngine.ReadThemeSettings(tmp, out readEn, out readBg);
                if (!cfgDark.Contains("#0b1020") || !readEn || readBg != "#0b1020")
                {
                    Console.Error.WriteLine("THEME_SWITCH_MISMATCH");
                    return 9;
                }
                opts.ThemeBg = "#16191e";
                CoreEngine.ApplyConfig(tmp, opts);
                string cfgMint = File.ReadAllText(System.IO.Path.Combine(tmp, "agarmor.config.json"), Encoding.UTF8);
                CoreEngine.ReadThemeSettings(tmp, out readEn, out readBg);
                if (!cfgMint.Contains("#16191e") || !readEn || readBg != "#16191e" || Theme.KindOf("#16191e") != "mint")
                {
                    Console.Error.WriteLine("THEME_MINT_MISMATCH");
                    return 10;
                }
                string[] legacyMints = new string[] { "#e8f7ef", "#111a17", "#16261c", "#385b50", "#c5e2d0", "#22272f" };
                for (int li = 0; li < legacyMints.Length; li++)
                {
                    File.WriteAllText(System.IO.Path.Combine(tmp, "agarmor.config.json"), cfgMint.Replace("#16191e", legacyMints[li]), new UTF8Encoding(false));
                    CoreEngine.ReadThemeSettings(tmp, out readEn, out readBg);
                    if (Theme.KindOf(legacyMints[li]) != "mint" || !readEn || readBg != "#16191e")
                    {
                        Console.Error.WriteLine("THEME_MINT_LEGACY_MISMATCH:" + legacyMints[li]);
                        return 14;
                    }
                }
                opts.ThemeBg = "#121417";
                CoreEngine.ApplyConfig(tmp, opts);
                string cfgNight = File.ReadAllText(System.IO.Path.Combine(tmp, "agarmor.config.json"), Encoding.UTF8);
                CoreEngine.ReadThemeSettings(tmp, out readEn, out readBg);
                if (!cfgNight.Contains("#121417") || !readEn || readBg != "#121417")
                {
                    Console.Error.WriteLine("THEME_DARK_MISMATCH");
                    return 11;
                }
                string[] allKinds = new string[] { "light", "dark", "neon", "mint" };
                for (int ti = 0; ti < allKinds.Length; ti++)
                {
                    Theme.ApplyPalette(allKinds[ti]);
                    if (Theme.ThemeKind != allKinds[ti])
                    {
                        Console.Error.WriteLine("PALETTE_KIND_MISMATCH:" + allKinds[ti]);
                        return 12;
                    }
                    if (Theme.ToggleBaseTemplate() == null || Theme.PillButtonTemplate("primary") == null
                        || Theme.PillButtonTemplate("secondary") == null || Theme.PillButtonTemplate("danger") == null
                        || Theme.CloseButtonTemplate() == null || Theme.TabButtonTemplate(true) == null
                        || Theme.ThemeSegmentTemplate(true) == null || Theme.DarkScrollBarStyle() == null)
                    {
                        Console.Error.WriteLine("PALETTE_TEMPLATE_FAIL:" + allKinds[ti]);
                        return 13;
                    }
                }
                Console.WriteLine("SETUP_SELFCHECK_OK");
                return 0;
            }
            finally
            {
                try { Directory.Delete(tmp, true); } catch { }
            }
        }
    }

    public static class Theme
    {
        public static FontFamily UiFont = new FontFamily("Comfortaa, Segoe UI");
        public static readonly FontFamily MonoFont = new FontFamily("Consolas, Courier New");

        public static void InitFonts()
        {
            try
            {
                string cacheDir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "AgArmor", "fonts-v1");
                Directory.CreateDirectory(cacheDir);
                ExtractFont(Program.FontRegularRes, System.IO.Path.Combine(cacheDir, "Comfortaa-Regular.ttf"));
                ExtractFont(Program.FontSemiBoldRes, System.IO.Path.Combine(cacheDir, "Comfortaa-SemiBold.ttf"));
                ExtractFont(Program.FontBoldRes, System.IO.Path.Combine(cacheDir, "Comfortaa-Bold.ttf"));
                string uriBase = new Uri(cacheDir + System.IO.Path.DirectorySeparatorChar).AbsoluteUri;
                UiFont = new FontFamily(new Uri(uriBase), "./#Comfortaa");
            }
            catch
            {
                UiFont = new FontFamily("Comfortaa, Segoe UI");
            }
        }

        private static void ExtractFont(string resName, string destPath)
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(resName))
            {
                if (s == null) return;
                if (File.Exists(destPath) && new FileInfo(destPath).Length == s.Length) return;
                using (FileStream fs = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.Read))
                {
                    s.CopyTo(fs);
                }
            }
        }

        public static SolidColorBrush Brush(string hex)
        {
            SolidColorBrush b = (SolidColorBrush)(new BrushConverter().ConvertFromString(hex));
            b.Freeze();
            return b;
        }

        public static Color Hex(string hex)
        {
            return (Color)ColorConverter.ConvertFromString(hex);
        }

        // ===== Theme palette engine (v2.3.14): light / dark / neon / mint =====
        private static SolidColorBrush LiveBrush(string hex)
        {
            return (SolidColorBrush)new BrushConverter().ConvertFromString(hex);
        }

        public static SolidColorBrush BgCard = LiveBrush("#141E36");
        public static SolidColorBrush BgInput = LiveBrush("#0A0F1F");
        public static SolidColorBrush BgTerminal = LiveBrush("#070B17");
        public static SolidColorBrush BorderSoft = LiveBrush("#368CB4FF");
        public static SolidColorBrush TextPrimary = LiveBrush("#F2F6FF");
        public static SolidColorBrush TextSecondary = LiveBrush("#AEC3EB");
        public static SolidColorBrush TextMuted = LiveBrush("#8299C4");
        public static SolidColorBrush AccentIce = LiveBrush("#93B7FF");
        public static SolidColorBrush AccentLavender = LiveBrush("#C2B4FF");
        public static SolidColorBrush AccentBlush = LiveBrush("#F2A6C8");
        public static SolidColorBrush StatusOk = LiveBrush("#4ADE80");
        public static SolidColorBrush StatusWarn = LiveBrush("#FBBF24");
        public static SolidColorBrush StatusErr = LiveBrush("#FB7185");
        public static SolidColorBrush StatusIdle = LiveBrush("#6E82A8");
        // chrome surfaces (mutable, shared by every control that references them)
        public static SolidColorBrush Chrome = LiveBrush("#1C2847");
        public static SolidColorBrush ChromeBorder = LiveBrush("#445E99");
        public static SolidColorBrush SoftCard = LiveBrush("#A8101930");
        public static SolidColorBrush SoftCard2 = LiveBrush("#A8121B34");
        public static SolidColorBrush BtnSoft = LiveBrush("#15203A");
        public static SolidColorBrush BtnSoftBorder = LiveBrush("#344D7F");
        public static SolidColorBrush RowBg = LiveBrush("#182544");
        public static SolidColorBrush RowBorder = LiveBrush("#395285");
        public static SolidColorBrush RowOpen = LiveBrush("#2A4073");
        public static SolidColorBrush RowOpenFg = LiveBrush("#F2F6FF");
        public static SolidColorBrush InputDeep = LiveBrush("#101930");
        public static SolidColorBrush InputDeepBorder = LiveBrush("#2B4170");
        public static SolidColorBrush PanelDeep = LiveBrush("#0D1528");
        public static SolidColorBrush PanelDeepBorder = LiveBrush("#2D4373");
        public static SolidColorBrush TabActive = LiveBrush("#253A6B");
        public static SolidColorBrush TabHover = LiveBrush("#253A6B");
        public static SolidColorBrush KnobOn = LiveBrush("#FFFFFF");
        public static SolidColorBrush KnobOff = LiveBrush("#C8D8F8");
        public static SolidColorBrush ChipText = LiveBrush("#D5E2FF");
        public static SolidColorBrush PrimaryOn = LiveBrush("#090E1C");
        public static SolidColorBrush DangerFg = LiveBrush("#FFDCEB");
        public static SolidColorBrush CardAlt = LiveBrush("#18223C");
        public static SolidColorBrush ProgressTrack = LiveBrush("#18223C");
        public static SolidColorBrush IconFill = LiveBrush("#337DA6FF");
        public static SolidColorBrush SelectionBrush = LiveBrush("#557DA6FF");
        public static SolidColorBrush BadgeBg = LiveBrush("#1A294D");
        public static SolidColorBrush BadgeOkBg = LiveBrush("#143326");
        public static SolidColorBrush BadgeWarnBg = LiveBrush("#332814");
        public static SolidColorBrush BadgeErrBg = LiveBrush("#381523");
        public static SolidColorBrush BadgeBg2 = LiveBrush("#101930");
        public static SolidColorBrush BadgeBg2Border = LiveBrush("#243A66");
        // shell-surface & nested-contrast brushes (equal base brushes on light/dark/neon; calibrated for inverted Mint)
        public static SolidColorBrush ShellTextPrimary = LiveBrush("#F2F6FF");
        public static SolidColorBrush ShellTextSecondary = LiveBrush("#AEC3EB");
        public static SolidColorBrush ShellTextMuted = LiveBrush("#8299C4");
        public static SolidColorBrush ShellBorder = LiveBrush("#368CB4FF");
        public static SolidColorBrush TabActiveFg = LiveBrush("#F2F6FF");
        public static SolidColorBrush TabInactiveFg = LiveBrush("#8299C4");
        public static SolidColorBrush HelpIconFg = LiveBrush("#93B7FF");
        public static SolidColorBrush InputFg = LiveBrush("#F2F6FF");
        public static SolidColorBrush InputMutedFg = LiveBrush("#AEC3EB");
        public static SolidColorBrush InputTimeFg = LiveBrush("#8299C4");
        public static SolidColorBrush InputCaret = LiveBrush("#93B7FF");

        // gradient / template colour strings
        public static string ThemeKind = "neon";
        public static string THover = "#22345E";
        public static string TShellHover = "#22345E";
        public static string TBtnSoftHover = "#22345E";
        public static string TTabActiveBg = "#253A6B", TTabActiveBorder = "#4D6EB5", TTabActiveHover = "#2D457C", TTabInactiveHover = "#1B2A4E";
        public static string TThemePillActive = "#253A6B", TThemePillActiveBorder = "#4D6EB5", TThemePillActiveHover = "#2D457C";
        public static string TCloseHover = "#B91C4A";
        public static string TAccent1 = "#7DA6FF", TAccent2 = "#AE9AFF", TAccent3 = "#EC9EC4";
        public static string TAccentH1 = "#95BCFF", TAccentH2 = "#C4B2FF", TAccentH3 = "#F5B4D4";
        public static string TPrimaryBorder = "#C8DCFF", TPrimaryFg = "#090E1C";
        public static string TPrimaryBg = null, TPrimaryHoverBg = null;
        public static string TSecondaryBg = "#17223E", TSecondaryHover = "#22335C", TSecondaryBorder = "#445E96", TSecondaryFg = "#ECF2FF";
        public static string TDangerBg = "#2A162E", TDangerHover = "#421F3B", TDangerBorder = "#7B3A5C", TDangerFg = "#FFDCEB";
        public static string TWin1 = "#FA0B1020", TWin2 = "#FA0D1429", TWin3 = "#FA0A0F1E";
        public static string TSide1 = "#E8111A33", TSide2 = "#DF141F3E", TSide3 = "#EC0D1428";
        public static string TGlass1 = "#B8192647", TGlass2 = "#A4121B35", TGlass3 = "#B00E162C";
        public static string TGlassBorder1 = "#44FFFFFF", TGlassBorder2 = "#2A93B7FF", TGlassBorder3 = "#1E486094";
        public static string TOuter1 = "#808FB4FF", TOuter2 = "#3E476094", TOuter3 = "#74B29EFF", TOuter4 = "#88F2A6C8";
        public static string TScrollThumb = "#4D93B7FF";
        public static string TTrackOff = "#1E2A47", TTrackOffBorder = "#384D7A", TTrackOnBorder = "#B2C9FF";
        public static string TTrackOn1 = "#7CA6FF", TTrackOn2 = "#B39BFF", TTrackOn3 = "#ED9EC4", TKnobOn = "#FFFFFF", TKnobOff = "#C8D8F8", TKnobShadowOpacity = "0.28", TFocus = "#84ADFF";
        // ambient & hero atmosphere tokens (theme-coordinated, zero neon bleed on Light/Dark/Mint)
        public static string TWinShadow = "#02040A";
        public static double TWinShadowOpacity = 0.66;
        public static string TOrb1 = "#387DA6FF", TOrb2 = "#2CF2A6C8", TOrb3 = "#24AE9AFF";
        public static string THalo1 = "#5893B7FF", THalo2 = "#28C2B4FF", THalo3 = "#00111932";
        public static string TRingShadow = "#88ACFF";
        public static double TRingShadowOpacity = 0.44;
        public static string TSpark1 = "#DCE8FF", TSpark2 = "#F2A6C8", TSpark3 = "#C2B4FF", TSpark4 = "#F2A6C8";
        public static double TSparkOpacity = 0.85;

        public static string KindOf(string bg)
        {
            string b = (bg ?? "").Trim().ToLowerInvariant();
            if (b == "#f7f7f4") return "light";
            if (b == "#121417") return "dark";
            if (b == "#16191e" || b == "#22272f" || b == "#c5e2d0" || b == "#385b50" || b == "#16261c" || b == "#16241c" || b == "#111a17" || b == "#e8f7ef") return "mint";
            if (b == "light" || b == "dark" || b == "neon" || b == "mint") return b;
            return "neon";
        }

        public static string BgOfKind(string kind)
        {
            string k = KindOf(kind);
            if (k == "light") return "#f7f7f4";
            if (k == "dark") return "#121417";
            if (k == "mint") return "#16191e";
            return "#0b1020";
        }

        private static void SetBr(SolidColorBrush b, string hex)
        {
            b.Color = (Color)ColorConverter.ConvertFromString(hex);
        }

        public static void ApplyPalette(string kindOrBg)
        {
            string kind = KindOf(kindOrBg);
            ThemeKind = kind;
            TPrimaryBg = null; TPrimaryHoverBg = null;
            if (kind == "light") { SetLight(); TShellHover = THover; TBtnSoftHover = THover; }
            else if (kind == "dark") { SetDark(); TShellHover = THover; TBtnSoftHover = THover; }
            else if (kind == "mint") SetMint();
            else { SetNeon(); TShellHover = THover; TBtnSoftHover = THover; }
        }

        private static void SetCommon(string bcard, string binput, string bterm, string bsoft, string tp, string ts, string tm, string ice, string lav, string blush, string ok, string warn, string err, string idle,
            string chrome, string chromeBd, string softCard, string softCard2, string btnSoft, string btnSoftBd, string rowBg, string rowBd, string rowOpen, string rowOpenFg, string inputDeep, string inputDeepBd, string panelDeep, string panelDeepBd,
            string tabActive, string tabHover, string knobOn, string knobOff, string chipText, string primaryOn, string dangerFg, string cardAlt, string progressTrack, string iconFill, string selBrush,
            string badgeBg, string badgeOk, string badgeWarn, string badgeErr, string badge2, string badge2Bd)
        {
            SetBr(BgCard, bcard); SetBr(BgInput, binput); SetBr(BgTerminal, bterm); SetBr(BorderSoft, bsoft);
            SetBr(TextPrimary, tp); SetBr(TextSecondary, ts); SetBr(TextMuted, tm);
            SetBr(AccentIce, ice); SetBr(AccentLavender, lav); SetBr(AccentBlush, blush);
            SetBr(StatusOk, ok); SetBr(StatusWarn, warn); SetBr(StatusErr, err); SetBr(StatusIdle, idle);
            SetBr(Chrome, chrome); SetBr(ChromeBorder, chromeBd); SetBr(SoftCard, softCard); SetBr(SoftCard2, softCard2);
            SetBr(BtnSoft, btnSoft); SetBr(BtnSoftBorder, btnSoftBd); SetBr(RowBg, rowBg); SetBr(RowBorder, rowBd); SetBr(RowOpen, rowOpen); SetBr(RowOpenFg, rowOpenFg);
            SetBr(InputDeep, inputDeep); SetBr(InputDeepBorder, inputDeepBd); SetBr(PanelDeep, panelDeep); SetBr(PanelDeepBorder, panelDeepBd);
            SetBr(TabActive, tabActive); SetBr(TabHover, tabHover); SetBr(KnobOn, knobOn); SetBr(KnobOff, knobOff); SetBr(ChipText, chipText); SetBr(PrimaryOn, primaryOn); SetBr(DangerFg, dangerFg);
            SetBr(CardAlt, cardAlt); SetBr(ProgressTrack, progressTrack); SetBr(IconFill, iconFill); SetBr(SelectionBrush, selBrush);
            SetBr(BadgeBg, badgeBg); SetBr(BadgeOkBg, badgeOk); SetBr(BadgeWarnBg, badgeWarn); SetBr(BadgeErrBg, badgeErr); SetBr(BadgeBg2, badge2); SetBr(BadgeBg2Border, badge2Bd);
            SetBr(ShellTextPrimary, tp); SetBr(ShellTextSecondary, ts); SetBr(ShellTextMuted, tm); SetBr(ShellBorder, bsoft);
            SetBr(TabActiveFg, tp); SetBr(TabInactiveFg, tm); SetBr(HelpIconFg, ice);
            SetBr(InputFg, tp); SetBr(InputMutedFg, ts); SetBr(InputTimeFg, tm); SetBr(InputCaret, ice);
        }

        private static void SetNeon()
        {
            // Outline Midnight Aurora (#0B1020 / #141E36) + Calm Muted 1px Neon-Blue Border (#86A6E8):
            // Clean flat cards without heavy orb haze; compact #86A6E8 accents on toggles & progress.
            SetCommon("#141E36", "#0D1528", "#080C18", "#2B3D66", "#F2F6FF", "#AEC3EB", "#8299C4", "#86A6E8", "#A2BFF8", "#C8DCFF", "#4ADE80", "#FBBF24", "#FB7185", "#6E82A8",
                "#141E36", "#86A6E8", "#FF141E36", "#FF0E1629", "#141E36", "#314675", "#141E36", "#314675", "#1C2A4A", "#A2BFF8", "#0D1528", "#2B3D66", "#0D1528", "#28395E",
                "#141E36", "#141E36", "#0B1020", "#AEC3EB", "#D5E2FF", "#F2F6FF", "#FFDCEB", "#18233F", "#1B2745", "#2686A6E8", "#4886A6E8",
                "#182544", "#143326", "#332814", "#381523", "#141E36", "#2B3D66");
            SetBr(ShellBorder, "#FF1F2D52");
            THover = "#1C2A4A";
            TTabActiveBg = "#141E36"; TTabActiveBorder = "#86A6E8"; TTabActiveHover = "#1C2A4A"; TTabInactiveHover = "#16213B";
            TThemePillActive = "#141E36"; TThemePillActiveBorder = "#86A6E8"; TThemePillActiveHover = "#1C2A4A";
            TCloseHover = "#B91C4A";
            TAccent1 = "#86A6E8"; TAccent2 = "#86A6E8"; TAccent3 = "#86A6E8";
            TAccentH1 = "#A2BFF8"; TAccentH2 = "#A2BFF8"; TAccentH3 = "#A2BFF8";
            TPrimaryBg = "#141E36"; TPrimaryHoverBg = "#1C2A4A"; TPrimaryBorder = "#86A6E8"; TPrimaryFg = "#F2F6FF";
            TSecondaryBg = "#141E36"; TSecondaryHover = "#1C2A4A"; TSecondaryBorder = "#314675"; TSecondaryFg = "#ECF2FF";
            TDangerBg = "#2A162E"; TDangerHover = "#421F3B"; TDangerBorder = "#7B3A5C"; TDangerFg = "#FFDCEB";
            TWin1 = "#FF0B1020"; TWin2 = "#FF0B1020"; TWin3 = "#FF0B1020";
            TSide1 = "#FF080C18"; TSide2 = "#FF080C18"; TSide3 = "#FF080C18";
            TGlass1 = "#FF141E36"; TGlass2 = "#FF141E36"; TGlass3 = "#FF141E36";
            TGlassBorder1 = "#FF86A6E8"; TGlassBorder2 = "#FF86A6E8"; TGlassBorder3 = "#FF86A6E8";
            TOuter1 = "#5586A6E8"; TOuter2 = "#2886A6E8"; TOuter3 = "#4086A6E8"; TOuter4 = "#5586A6E8";
            TScrollThumb = "#6686A6E8";
            TTrackOff = "#1E2A47"; TTrackOffBorder = "#334873"; TTrackOnBorder = "#A2BFF8";
            TTrackOn1 = "#86A6E8"; TTrackOn2 = "#86A6E8"; TTrackOn3 = "#86A6E8"; TKnobOn = "#0B1020"; TKnobOff = "#AEC3EB"; TKnobShadowOpacity = "0.26"; TFocus = "#A2BFF8";
            TWinShadow = "#02040A"; TWinShadowOpacity = 0.64;
            TOrb1 = "#00000000"; TOrb2 = "#00000000"; TOrb3 = "#00000000";
            THalo1 = "#00000000"; THalo2 = "#00000000"; THalo3 = "#000B1020";
            TRingShadow = "#86A6E8"; TRingShadowOpacity = 0.24;
            TSpark1 = "#A2BFF8"; TSpark2 = "#86A6E8"; TSpark3 = "#C2B4FF"; TSpark4 = "#7A94CC"; TSparkOpacity = 0.55;
        }

        private static void SetDark()
        {
            // Outline Obsidian Graphite (#121417 / #1B1F24) + Crisp 1px Warm-Paper Border (#E8E6DF from Light):
            // Clean neutral graphite cards framed in warm paper; compact #E8E6DF accents on toggles & progress.
            SetCommon("#1B1F24", "#101216", "#0D0F12", "#303640", "#F2F4F7", "#B3BCC7", "#808B98", "#E8E6DF", "#D5D2C8", "#F7F7F4", "#4ADE80", "#FBBF24", "#F87171", "#6E7885",
                "#1B1F24", "#E8E6DF", "#FF1B1F24", "#FF101216", "#1B1F24", "#363E49", "#1B1F24", "#363E49", "#252B33", "#E8E6DF", "#101216", "#303640", "#101216", "#2E333C",
                "#1B1F24", "#1B1F24", "#121417", "#B3BCC7", "#E2E8EE", "#F2F4F7", "#FCA5A5", "#20252C", "#242930", "#24E8E6DF", "#44E8E6DF",
                "#22272E", "#142E22", "#312714", "#33191D", "#1B1F24", "#303640");
            SetBr(ShellBorder, "#FF272B33");
            THover = "#252B33";
            TTabActiveBg = "#1B1F24"; TTabActiveBorder = "#E8E6DF"; TTabActiveHover = "#252B33"; TTabInactiveHover = "#1E2228";
            TThemePillActive = "#1B1F24"; TThemePillActiveBorder = "#E8E6DF"; TThemePillActiveHover = "#252B33";
            TCloseHover = "#B91C1C";
            TAccent1 = "#E8E6DF"; TAccent2 = "#E8E6DF"; TAccent3 = "#E8E6DF";
            TAccentH1 = "#F7F7F4"; TAccentH2 = "#F7F7F4"; TAccentH3 = "#F7F7F4";
            TPrimaryBg = "#1B1F24"; TPrimaryHoverBg = "#252B33"; TPrimaryBorder = "#E8E6DF"; TPrimaryFg = "#F2F4F7";
            TSecondaryBg = "#1B1F24"; TSecondaryHover = "#252B33"; TSecondaryBorder = "#363E49"; TSecondaryFg = "#EDF1F5";
            TDangerBg = "#28181A"; TDangerHover = "#3A2024"; TDangerBorder = "#6A343B"; TDangerFg = "#FCA5A5";
            TWin1 = "#FF121417"; TWin2 = "#FF121417"; TWin3 = "#FF121417";
            TSide1 = "#FF0D0F12"; TSide2 = "#FF0D0F12"; TSide3 = "#FF0D0F12";
            TGlass1 = "#FF1B1F24"; TGlass2 = "#FF1B1F24"; TGlass3 = "#FF1B1F24";
            TGlassBorder1 = "#FFE8E6DF"; TGlassBorder2 = "#FFE8E6DF"; TGlassBorder3 = "#FFE8E6DF";
            TOuter1 = "#55E8E6DF"; TOuter2 = "#26E8E6DF"; TOuter3 = "#3EE8E6DF"; TOuter4 = "#55E8E6DF";
            TScrollThumb = "#66E8E6DF";
            TTrackOff = "#23282F"; TTrackOffBorder = "#3A424D"; TTrackOnBorder = "#D5D2C8";
            TTrackOn1 = "#E8E6DF"; TTrackOn2 = "#E8E6DF"; TTrackOn3 = "#E8E6DF"; TKnobOn = "#121417"; TKnobOff = "#B3BCC7"; TKnobShadowOpacity = "0.26"; TFocus = "#F7F7F4";
            TWinShadow = "#000000"; TWinShadowOpacity = 0.62;
            TOrb1 = "#00000000"; TOrb2 = "#00000000"; TOrb3 = "#00000000";
            THalo1 = "#00000000"; THalo2 = "#00000000"; THalo3 = "#00121417";
            TRingShadow = "#E8E6DF"; TRingShadowOpacity = 0.20;
            TSpark1 = "#F7F7F4"; TSpark2 = "#D5D2C8"; TSpark3 = "#E8E6DF"; TSpark4 = "#8E96A0"; TSparkOpacity = 0.55;
        }

        private static void SetLight()
        {
            // Outline Ink-on-Paper (#F7F7F4 / #FFFFFF) + Crisp 1px Dark-Graphite Border (#2A3038 from Dark):
            // Crisp flat paper cards framed in dark graphite; compact #22272E accents on toggles & progress.
            SetCommon("#FFFFFF", "#F4F3EE", "#F4F3EE", "#C4C0B5", "#171715", "#4A4842", "#6E6A61", "#22272E", "#383F48", "#5A6068", "#1E8E52", "#B07219", "#B83227", "#8A867D",
                "#FFFFFF", "#2A3038", "#FFFFFFFF", "#FFE7E4DC", "#FFFFFF", "#B8B4A8", "#F4F3EE", "#C4C0B5", "#22272E", "#FFFFFF", "#F4F3EE", "#C4C0B5", "#FFE7E4DC", "#FFB8B4A8",
                "#FFFFFF", "#FFFFFF", "#FFFFFF", "#FFFFFF", "#171715", "#171715", "#A82A20", "#F7F7F4", "#DFDDD4", "#1622272E", "#302A3038",
                "#ECEBE5", "#E4F4EB", "#F9EED8", "#FBE4E2", "#FFFFFF", "#C4C0B5");
            SetBr(ShellBorder, "#FFD8D4C9");
            THover = "#E3E1D8";
            TTabActiveBg = "#FFFFFF"; TTabActiveBorder = "#2A3038"; TTabActiveHover = "#F7F7F4"; TTabInactiveHover = "#DFDDD4";
            TThemePillActive = "#FFFFFF"; TThemePillActiveBorder = "#2A3038"; TThemePillActiveHover = "#F7F7F4";
            TCloseHover = "#DC3D32";
            TAccent1 = "#22272E"; TAccent2 = "#22272E"; TAccent3 = "#22272E";
            TAccentH1 = "#2E3540"; TAccentH2 = "#2E3540"; TAccentH3 = "#2E3540";
            TPrimaryBg = "#FFFFFF"; TPrimaryHoverBg = "#F1F0EA"; TPrimaryBorder = "#2A3038"; TPrimaryFg = "#171715";
            TSecondaryBg = "#FFFFFF"; TSecondaryHover = "#F1F0EA"; TSecondaryBorder = "#B8B4A8"; TSecondaryFg = "#171715";
            TDangerBg = "#FDF1F0"; TDangerHover = "#F9DFDD"; TDangerBorder = "#E2ADA8"; TDangerFg = "#A82A20";
            TWin1 = "#FFF7F7F4"; TWin2 = "#FFF7F7F4"; TWin3 = "#FFF7F7F4";
            TSide1 = "#FFEFECE5"; TSide2 = "#FFEFECE5"; TSide3 = "#FFEFECE5";
            TGlass1 = "#FFFFFFFF"; TGlass2 = "#FFFFFFFF"; TGlass3 = "#FFFFFFFF";
            TGlassBorder1 = "#FF2A3038"; TGlassBorder2 = "#FF2A3038"; TGlassBorder3 = "#FF2A3038";
            TOuter1 = "#442A3038"; TOuter2 = "#222A3038"; TOuter3 = "#332A3038"; TOuter4 = "#442A3038";
            TScrollThumb = "#662A3038";
            TTrackOff = "#D5D2C8"; TTrackOffBorder = "#B3B0A5"; TTrackOnBorder = "#121417";
            TTrackOn1 = "#22272E"; TTrackOn2 = "#22272E"; TTrackOn3 = "#22272E"; TKnobOn = "#FFFFFF"; TKnobOff = "#FFFFFF"; TKnobShadowOpacity = "0.22"; TFocus = "#121417";
            TWinShadow = "#171715"; TWinShadowOpacity = 0.22;
            TOrb1 = "#00000000"; TOrb2 = "#00000000"; TOrb3 = "#00000000";
            THalo1 = "#00000000"; THalo2 = "#00000000"; THalo3 = "#00F7F7F4";
            TRingShadow = "#2A3038"; TRingShadowOpacity = 0.16;
            TSpark1 = "#2A3038"; TSpark2 = "#6E6A61"; TSpark3 = "#383F48"; TSpark4 = "#8A867D"; TSparkOpacity = 0.50;
        }

        private static void SetMint()
        {
            // Outline Matte Graphite (#16191E / #1E2228) + Crisp 1px Matte Mint (#CDE8D7) Borders:
            // Mirrors the IDE composer aesthetic — zero large solid light-mint slabs; compact #CDE8D7 accents on toggles & progress.
            SetCommon("#1E2228", "#14171C", "#111317", "#323842", "#F2F4F7", "#B3BCC7", "#808B98", "#CDE8D7", "#A3C8B2", "#E2F4E9", "#4ADE80", "#FBBF24", "#F87171", "#737D8C",
                "#1E2228", "#CDE8D7", "#FF1E2228", "#FF14171C", "#1E2228", "#3A434E", "#1E2228", "#3A434E", "#252B33", "#CDE8D7", "#14171C", "#323842", "#14171C", "#303640",
                "#1E2228", "#1E2228", "#16191E", "#B3BCC7", "#E6EDF2", "#F2F4F7", "#FCA5A5", "#22272F", "#252A32", "#26CDE8D7", "#48CDE8D7",
                "#22272F", "#173025", "#332914", "#351B20", "#1E2228", "#323842");
            SetBr(ShellTextPrimary, "#F2F4F7"); SetBr(ShellTextSecondary, "#B3BCC7"); SetBr(ShellTextMuted, "#808B98"); SetBr(ShellBorder, "#FF2A2F38");
            SetBr(TabActiveFg, "#F2F4F7"); SetBr(TabInactiveFg, "#8B95A3"); SetBr(HelpIconFg, "#CDE8D7");
            SetBr(InputFg, "#F2F4F7"); SetBr(InputMutedFg, "#B3BCC7"); SetBr(InputTimeFg, "#808B98"); SetBr(InputCaret, "#CDE8D7");
            THover = "#252B33";
            TShellHover = "#22272F";
            TBtnSoftHover = "#252B33";
            TTabActiveBg = "#1E2228"; TTabActiveBorder = "#CDE8D7"; TTabActiveHover = "#252B33"; TTabInactiveHover = "#22272F";
            TThemePillActive = "#1E2228"; TThemePillActiveBorder = "#CDE8D7"; TThemePillActiveHover = "#252B33";
            TCloseHover = "#B91C1C";
            TAccent1 = "#CDE8D7"; TAccent2 = "#CDE8D7"; TAccent3 = "#CDE8D7";
            TAccentH1 = "#DCF2E4"; TAccentH2 = "#DCF2E4"; TAccentH3 = "#DCF2E4";
            TPrimaryBg = "#1E2228"; TPrimaryHoverBg = "#252B33"; TPrimaryBorder = "#CDE8D7"; TPrimaryFg = "#F2F4F7";
            TSecondaryBg = "#1E2228"; TSecondaryHover = "#252B33"; TSecondaryBorder = "#3A434E"; TSecondaryFg = "#F2F4F7";
            TDangerBg = "#2D1C21"; TDangerHover = "#3D242C"; TDangerBorder = "#6E3A46"; TDangerFg = "#FCA5A5";
            TWin1 = "#FF16191E"; TWin2 = "#FF16191E"; TWin3 = "#FF16191E";
            TSide1 = "#FF111317"; TSide2 = "#FF111317"; TSide3 = "#FF111317";
            TGlass1 = "#FF1E2228"; TGlass2 = "#FF1E2228"; TGlass3 = "#FF1E2228";
            TGlassBorder1 = "#FFCDE8D7"; TGlassBorder2 = "#FFCDE8D7"; TGlassBorder3 = "#FFCDE8D7";
            TOuter1 = "#55CDE8D7"; TOuter2 = "#28CDE8D7"; TOuter3 = "#40CDE8D7"; TOuter4 = "#55CDE8D7";
            TScrollThumb = "#77CDE8D7";
            TTrackOff = "#2B313A"; TTrackOffBorder = "#3D4552"; TTrackOnBorder = "#B9DAC5";
            TTrackOn1 = "#CDE8D7"; TTrackOn2 = "#CDE8D7"; TTrackOn3 = "#CDE8D7"; TKnobOn = "#16191E"; TKnobOff = "#B3BCC7"; TKnobShadowOpacity = "0.26"; TFocus = "#CDE8D7";
            TWinShadow = "#000000"; TWinShadowOpacity = 0.62;
            TOrb1 = "#00000000"; TOrb2 = "#00000000"; TOrb3 = "#00000000";
            THalo1 = "#00000000"; THalo2 = "#00000000"; THalo3 = "#0016191E";
            TRingShadow = "#CDE8D7"; TRingShadowOpacity = 0.22;
            TSpark1 = "#CDE8D7"; TSpark2 = "#9AC2AC"; TSpark3 = "#CDE8D7"; TSpark4 = "#8AB39E"; TSparkOpacity = 0.55;
        }

        public static LinearGradientBrush WindowBackdropBrush()
        {
            LinearGradientBrush g = new LinearGradientBrush();
            g.StartPoint = new Point(0, 0);
            g.EndPoint = new Point(1, 1);
            g.GradientStops.Add(new GradientStop(Hex(TWin1), 0.0));
            g.GradientStops.Add(new GradientStop(Hex(TWin2), 0.52));
            g.GradientStops.Add(new GradientStop(Hex(TWin3), 1.0));
            g.Freeze();
            return g;
        }

        public static LinearGradientBrush AccentGradient()
        {
            LinearGradientBrush g = new LinearGradientBrush();
            g.StartPoint = new Point(0, 0);
            g.EndPoint = new Point(1, 1);
            g.GradientStops.Add(new GradientStop(Hex(TAccent1), 0.0));
            g.GradientStops.Add(new GradientStop(Hex(TAccent2), 0.56));
            g.GradientStops.Add(new GradientStop(Hex(TAccent3), 1.0));
            g.Freeze();
            return g;
        }

        public static LinearGradientBrush SidebarGradient()
        {
            LinearGradientBrush g = new LinearGradientBrush();
            g.StartPoint = new Point(0, 0);
            g.EndPoint = new Point(0.5, 1);
            g.GradientStops.Add(new GradientStop(Hex(TSide1), 0.0));
            g.GradientStops.Add(new GradientStop(Hex(TSide2), 0.48));
            g.GradientStops.Add(new GradientStop(Hex(TSide3), 1.0));
            g.Freeze();
            return g;
        }

        public static LinearGradientBrush GlassCardBrush()
        {
            LinearGradientBrush g = new LinearGradientBrush();
            g.StartPoint = new Point(0, 0);
            g.EndPoint = new Point(0, 1);
            g.GradientStops.Add(new GradientStop(Hex(TGlass1), 0.0));
            g.GradientStops.Add(new GradientStop(Hex(TGlass2), 0.45));
            g.GradientStops.Add(new GradientStop(Hex(TGlass3), 1.0));
            g.Freeze();
            return g;
        }

        public static LinearGradientBrush GlassBorderBrush()
        {
            LinearGradientBrush g = new LinearGradientBrush();
            g.StartPoint = new Point(0, 0);
            g.EndPoint = new Point(0, 1);
            g.GradientStops.Add(new GradientStop(Hex(TGlassBorder1), 0.0));
            g.GradientStops.Add(new GradientStop(Hex(TGlassBorder2), 0.30));
            g.GradientStops.Add(new GradientStop(Hex(TGlassBorder3), 1.0));
            g.Freeze();
            return g;
        }

        public static LinearGradientBrush OuterBorderGradient()
        {
            LinearGradientBrush g = new LinearGradientBrush();
            g.StartPoint = new Point(0, 0);
            g.EndPoint = new Point(1, 1);
            g.GradientStops.Add(new GradientStop(Hex(TOuter1), 0.0));
            g.GradientStops.Add(new GradientStop(Hex(TOuter2), 0.48));
            g.GradientStops.Add(new GradientStop(Hex(TOuter3), 0.82));
            g.GradientStops.Add(new GradientStop(Hex(TOuter4), 1.0));
            g.Freeze();
            return g;
        }

        public static Style DarkScrollBarStyle()
        {
            string xaml =
                "<Style xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='ScrollBar'>" +
                "<Setter Property='Width' Value='6'/>" +
                "<Setter Property='MinWidth' Value='6'/>" +
                "<Setter Property='Background' Value='Transparent'/>" +
                "<Setter Property='Template'><Setter.Value>" +
                "<ControlTemplate TargetType='ScrollBar'>" +
                "<Grid Background='Transparent' Margin='2,4,0,4'>" +
                "<Track x:Name='PART_Track' IsDirectionReversed='True'>" +
                "<Track.Thumb><Thumb Cursor='Hand'><Thumb.Template><ControlTemplate TargetType='Thumb'>" +
                "<Border CornerRadius='3' Background='" + TScrollThumb + "'/>" +
                "</ControlTemplate></Thumb.Template></Thumb></Track.Thumb>" +
                "</Track></Grid>" +
                "</ControlTemplate></Setter.Value></Setter>" +
                "</Style>";
            return (Style)XamlReader.Parse(xaml);
        }

        public static ControlTemplate ToggleBaseTemplate()
        {
            string xaml =
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='CheckBox'>" +
                "<Grid Background='Transparent' Cursor='Hand' Width='44' Height='24'>" +
                "<Border x:Name='TrackOff' Width='44' Height='24' CornerRadius='12' Background='" + TTrackOff + "' BorderBrush='" + TTrackOffBorder + "' BorderThickness='1'/>" +
                "<Border x:Name='TrackOn' Width='44' Height='24' CornerRadius='12' Opacity='0' BorderBrush='" + TTrackOnBorder + "' BorderThickness='1'>" +
                "<Border.Background><LinearGradientBrush StartPoint='0,0' EndPoint='1,1'>" +
                "<GradientStop Color='" + TTrackOn1 + "' Offset='0'/><GradientStop Color='" + TTrackOn2 + "' Offset='0.58'/><GradientStop Color='" + TTrackOn3 + "' Offset='1'/>" +
                "</LinearGradientBrush></Border.Background>" +
                "</Border>" +
                "<Ellipse x:Name='Knob' Width='18' Height='18' Fill='" + TKnobOff + "' HorizontalAlignment='Left' VerticalAlignment='Center' Margin='3,0,0,0'>" +
                "<Ellipse.RenderTransform><TranslateTransform x:Name='KnobX' X='0'/></Ellipse.RenderTransform>" +
                "<Ellipse.Effect><DropShadowEffect Color='#000000' BlurRadius='4' ShadowDepth='1' Opacity='" + TKnobShadowOpacity + "'/></Ellipse.Effect>" +
                "</Ellipse>" +
                "</Grid>" +
                "<ControlTemplate.Triggers>" +
                "<Trigger Property='IsEnabled' Value='False'><Setter Property='Opacity' Value='0.45'/></Trigger>" +
                "</ControlTemplate.Triggers>" +
                "</ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        public static ControlTemplate PillButtonTemplate(string variant)
        {
            bool primary = variant == "primary";
            bool danger = variant == "danger";
            string bg = primary
                ? (TPrimaryBg != null
                    ? "<SolidColorBrush Color='" + TPrimaryBg + "'/>"
                    : "<LinearGradientBrush StartPoint='0,0' EndPoint='1,1'><GradientStop Color='" + TAccent1 + "' Offset='0'/><GradientStop Color='" + TAccent2 + "' Offset='0.58'/><GradientStop Color='" + TAccent3 + "' Offset='1'/></LinearGradientBrush>")
                : (danger ? "<SolidColorBrush Color='" + TDangerBg + "'/>" : "<SolidColorBrush Color='" + TSecondaryBg + "'/>");
            string bgHover = primary
                ? (TPrimaryHoverBg != null
                    ? "<SolidColorBrush Color='" + TPrimaryHoverBg + "'/>"
                    : "<LinearGradientBrush StartPoint='0,0' EndPoint='1,1'><GradientStop Color='" + TAccentH1 + "' Offset='0'/><GradientStop Color='" + TAccentH2 + "' Offset='0.58'/><GradientStop Color='" + TAccentH3 + "' Offset='1'/></LinearGradientBrush>")
                : (danger ? "<SolidColorBrush Color='" + TDangerHover + "'/>" : "<SolidColorBrush Color='" + TSecondaryHover + "'/>");
            string border = primary ? TPrimaryBorder : (danger ? TDangerBorder : TSecondaryBorder);
            string fg = primary ? TPrimaryFg : (danger ? TDangerFg : TSecondaryFg);

            string xaml =
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='Button'>" +
                "<Border x:Name='Bd' CornerRadius='11' BorderThickness='1' BorderBrush='" + border + "' Padding='{TemplateBinding Padding}' RenderTransformOrigin='0.5,0.5'>" +
                "<Border.RenderTransform><ScaleTransform x:Name='Sc' ScaleX='1' ScaleY='1'/></Border.RenderTransform>" +
                "<Border.Background>" + bg + "</Border.Background>" +
                "<ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center' TextElement.Foreground='" + fg + "'/>" +
                "</Border>" +
                "<ControlTemplate.Triggers>" +
                "<Trigger Property='IsMouseOver' Value='True'>" +
                "<Setter TargetName='Bd' Property='Background'><Setter.Value>" + bgHover + "</Setter.Value></Setter>" +
                "</Trigger>" +
                "<Trigger Property='IsPressed' Value='True'>" +
                "<Trigger.EnterActions><BeginStoryboard><Storyboard>" +
                "<DoubleAnimation Storyboard.TargetName='Sc' Storyboard.TargetProperty='ScaleX' To='0.97' Duration='0:0:0.08'/>" +
                "<DoubleAnimation Storyboard.TargetName='Sc' Storyboard.TargetProperty='ScaleY' To='0.97' Duration='0:0:0.08'/>" +
                "</Storyboard></BeginStoryboard></Trigger.EnterActions>" +
                "<Trigger.ExitActions><BeginStoryboard><Storyboard>" +
                "<DoubleAnimation Storyboard.TargetName='Sc' Storyboard.TargetProperty='ScaleX' To='1' Duration='0:0:0.12'/>" +
                "<DoubleAnimation Storyboard.TargetName='Sc' Storyboard.TargetProperty='ScaleY' To='1' Duration='0:0:0.12'/>" +
                "</Storyboard></BeginStoryboard></Trigger.ExitActions>" +
                "</Trigger>" +
                "<Trigger Property='IsEnabled' Value='False'><Setter TargetName='Bd' Property='Opacity' Value='0.42'/></Trigger>" +
                "</ControlTemplate.Triggers>" +
                "</ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        public static ControlTemplate RoundedTextBoxTemplate()
        {
            string xaml =
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='TextBox'>" +
                "<Border x:Name='Bd' CornerRadius='9' Background='{TemplateBinding Background}' " +
                "BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}' Padding='{TemplateBinding Padding}'>" +
                "<ScrollViewer x:Name='PART_ContentHost' Margin='0' VerticalAlignment='Center'/>" +
                "</Border>" +
                "<ControlTemplate.Triggers>" +
                "<Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='Bd' Property='BorderBrush' Value='" + TFocus + "'/></Trigger>" +
                "<Trigger Property='IsEnabled' Value='False'><Setter TargetName='Bd' Property='Opacity' Value='0.5'/></Trigger>" +
                "</ControlTemplate.Triggers>" +
                "</ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        public static ControlTemplate GhostButtonTemplate(string hoverHex, int radius)
        {
            string xaml =
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='Button'>" +
                "<Border x:Name='Bd' CornerRadius='" + radius + "' Background='{TemplateBinding Background}' BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}' Padding='{TemplateBinding Padding}'>" +
                "<ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center'/>" +
                "</Border>" +
                "<ControlTemplate.Triggers>" +
                "<Trigger Property='IsMouseOver' Value='True'><Setter TargetName='Bd' Property='Background' Value='" + hoverHex + "'/></Trigger>" +
                "</ControlTemplate.Triggers>" +
                "</ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        public static ControlTemplate TabButtonTemplate(bool active)
        {
            string bg = active ? TTabActiveBg : "Transparent";
            string bd = active ? TTabActiveBorder : "Transparent";
            string hv = active ? TTabActiveHover : TTabInactiveHover;
            string xaml =
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='Button'>" +
                "<Border x:Name='Bd' CornerRadius='8' Background='" + bg + "' BorderBrush='" + bd + "' BorderThickness='1' Padding='{TemplateBinding Padding}'>" +
                "<ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center'/>" +
                "</Border>" +
                "<ControlTemplate.Triggers>" +
                "<Trigger Property='IsMouseOver' Value='True'><Setter TargetName='Bd' Property='Background' Value='" + hv + "'/></Trigger>" +
                "</ControlTemplate.Triggers>" +
                "</ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        public static ControlTemplate ThemeSegmentTemplate(bool active)
        {
            string bg = active ? TThemePillActive : "Transparent";
            string bd = active ? TThemePillActiveBorder : "Transparent";
            string hv = active ? TThemePillActiveHover : THover;
            string xaml =
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='Button'>" +
                "<Border x:Name='Bd' CornerRadius='7' Background='" + bg + "' BorderBrush='" + bd + "' BorderThickness='1' Padding='{TemplateBinding Padding}'>" +
                "<ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center'/>" +
                "</Border>" +
                "<ControlTemplate.Triggers>" +
                "<Trigger Property='IsMouseOver' Value='True'><Setter TargetName='Bd' Property='Background' Value='" + hv + "'/></Trigger>" +
                "</ControlTemplate.Triggers>" +
                "</ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        public static ControlTemplate CloseButtonTemplate()
        {
            string xaml =
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' " +
                "xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='Button'>" +
                "<Border x:Name='Bd' CornerRadius='8' Background='Transparent'>" +
                "<Path x:Name='Ic' Data='M 0,0 L 9,9 M 9,0 L 0,9' Stroke='{TemplateBinding Foreground}' StrokeThickness='1.6' " +
                "StrokeStartLineCap='Round' StrokeEndLineCap='Round' Width='9' Height='9' Stretch='Uniform' HorizontalAlignment='Center' VerticalAlignment='Center'/>" +
                "</Border>" +
                "<ControlTemplate.Triggers>" +
                "<Trigger Property='IsMouseOver' Value='True'>" +
                "<Setter TargetName='Bd' Property='Background' Value='" + TCloseHover + "'/>" +
                "<Setter TargetName='Ic' Property='Stroke' Value='#FFFFFF'/>" +
                "</Trigger>" +
                "</ControlTemplate.Triggers>" +
                "</ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        public static System.Windows.Shapes.Path VectorIcon(string data, double size, SolidColorBrush stroke, double thickness)
        {
            System.Windows.Shapes.Path p = new System.Windows.Shapes.Path();
            p.Data = Geometry.Parse(data);
            p.Stroke = stroke;
            p.StrokeThickness = thickness;
            p.StrokeStartLineCap = PenLineCap.Round;
            p.StrokeEndLineCap = PenLineCap.Round;
            p.StrokeLineJoin = PenLineJoin.Round;
            p.Width = size;
            p.Height = size;
            p.Stretch = Stretch.Uniform;
            p.VerticalAlignment = VerticalAlignment.Center;
            p.HorizontalAlignment = HorizontalAlignment.Center;
            return p;
        }
    }

    public static class CoreEngine
    {
        public static string FindAntigravityRoot()
        {
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string[] roots = new string[]
            {
                System.IO.Path.Combine(local, "Programs", "antigravity"),
                System.IO.Path.Combine(local, "Programs", "Antigravity"),
                System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Antigravity")
            };
            for (int i = 0; i < roots.Length; i++)
            {
                if (File.Exists(System.IO.Path.Combine(roots[i], "Antigravity.exe"))) return roots[i];
            }
            return null;
        }

        public static string ReadAsarVersion(string hostRoot)
        {
            if (string.IsNullOrEmpty(hostRoot)) return null;
            string asar = System.IO.Path.Combine(hostRoot, "resources", "app.asar");
            if (!File.Exists(asar)) return null;
            try
            {
                using (FileStream fs = new FileStream(asar, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (BinaryReader br = new BinaryReader(fs))
                {
                    uint p0 = br.ReadUInt32();
                    if (p0 != 4) return null;
                    uint headerTotal = br.ReadUInt32();
                    br.ReadUInt32();
                    uint jsonLen = br.ReadUInt32();
                    if (jsonLen > 16 * 1024 * 1024) return null;
                    string headerJson = Encoding.UTF8.GetString(br.ReadBytes((int)jsonLen));
                    JavaScriptSerializer ser = new JavaScriptSerializer();
                    ser.MaxJsonLength = 32 * 1024 * 1024;
                    Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(headerJson);
                    Dictionary<string, object> files = root["files"] as Dictionary<string, object>;
                    Dictionary<string, object> pkg = files["package.json"] as Dictionary<string, object>;
                    long offset = Convert.ToInt64(pkg["offset"]);
                    int size = Convert.ToInt32(pkg["size"]);
                    fs.Seek(8 + headerTotal + offset, SeekOrigin.Begin);
                    string pkgJson = Encoding.UTF8.GetString(br.ReadBytes(size));
                    Dictionary<string, object> pkgObj = ser.Deserialize<Dictionary<string, object>>(pkgJson);
                    return pkgObj.ContainsKey("version") ? Convert.ToString(pkgObj["version"]) : null;
                }
            }
            catch { return null; }
        }

        public static string GetNodeVersion()
        {
            try
            {
                string stdout, stderr;
                int rc = RunProcess("node", "-v", null, out stdout, out stderr, null);
                if (rc == 0 && !string.IsNullOrWhiteSpace(stdout)) return stdout.Trim();
            }
            catch { }
            return null;
        }

        public static bool IsPortOpen(int port)
        {
            try
            {
                using (TcpClient c = new TcpClient())
                {
                    IAsyncResult ar = c.BeginConnect("127.0.0.1", port, null, null);
                    bool ok = ar.AsyncWaitHandle.WaitOne(180);
                    if (!ok) return false;
                    c.EndConnect(ar);
                    return true;
                }
            }
            catch { return false; }
        }

        public static void ExtractPayload(string targetDir, Action<string> log)
        {
            Directory.CreateDirectory(targetDir);
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream(Program.PayloadResource))
            {
                if (stream == null) throw new InvalidOperationException("Embedded release payload not found.");
                using (ZipArchive zip = new ZipArchive(stream, ZipArchiveMode.Read))
                {
                    int count = 0;
                    foreach (ZipArchiveEntry entry in zip.Entries)
                    {
                        string rel = entry.FullName.Replace('\\', '/');
                        int slash = rel.IndexOf('/');
                        if (slash >= 0) rel = rel.Substring(slash + 1);
                        if (string.IsNullOrEmpty(rel)) continue;

                        string dest = System.IO.Path.Combine(targetDir, rel.Replace('/', System.IO.Path.DirectorySeparatorChar));
                        // Upgrades must not wipe operator settings (probeGate, thresholds, modelMap, etc.).
                        // Keep the existing config; ApplyConfig() then merges the setup-tab options into it.
                        if (rel == "agarmor.config.json" && File.Exists(dest)) continue;
                        if (rel.EndsWith("/"))
                        {
                            Directory.CreateDirectory(dest);
                            continue;
                        }
                        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(dest));
                        using (Stream es = entry.Open())
                        using (FileStream fs = new FileStream(dest, FileMode.Create, FileAccess.Write, FileShare.None))
                        {
                            es.CopyTo(fs);
                        }
                        count++;
                    }
                    if (log != null) log("Extracted " + count + " files to " + targetDir);
                }
            }
        }

        public static void ApplyConfig(string installDir, AppOptions opts)
        {
            string cfgPath = System.IO.Path.Combine(installDir, "agarmor.config.json");
            JavaScriptSerializer ser = new JavaScriptSerializer();
            Dictionary<string, object> root = File.Exists(cfgPath)
                ? ser.Deserialize<Dictionary<string, object>>(File.ReadAllText(cfgPath, Encoding.UTF8))
                : new Dictionary<string, object>();

            Dictionary<string, object> divert = EnsureSection(root, "divert");
            divert["port"] = opts.ProxyPort;
            divert["proxy"] = (opts.UpstreamProxy ?? "").Trim();

            Dictionary<string, object> badge = EnsureSection(root, "badge");
            badge["enabled"] = opts.ShowBadge;

            Dictionary<string, object> watermark = EnsureSection(root, "watermark");
            string tbRaw = (opts.ThemeBg ?? "").Trim().ToLowerInvariant();
            string themeBg = (tbRaw == "#0b1020" || tbRaw == "#121417" || tbRaw == "#16191e" || tbRaw == "#f7f7f4")
                ? tbRaw
                : ((tbRaw == "#e8f7ef" || tbRaw == "#111a17" || tbRaw == "#16261c" || tbRaw == "#16241c" || tbRaw == "#385b50" || tbRaw == "#c5e2d0" || tbRaw == "#22272f") ? "#16191e" : "#f7f7f4");
            watermark["enabled"] = opts.DarkTheme;
            watermark["bg"] = themeBg;
            watermark["logo"] = false;
            watermark["font"] = opts.ComfortaaFont;
            watermark["rounded"] = opts.DarkTheme;
            if (!watermark.ContainsKey("logoOpacity")) watermark["logoOpacity"] = 0.08;

            Dictionary<string, object> steps = EnsureSection(root, "steps");
            steps["disableNative"] = opts.SafeStepsAnalogue;
            steps["analogue"] = opts.SafeStepsAnalogue;
            if (!opts.SafeStepsAnalogue)
            {
                try
                {
                    string stepsState = System.IO.Path.Combine(installDir, "state", "steps.json");
                    if (File.Exists(stepsState)) File.Delete(stepsState);
                }
                catch { }
            }

            Dictionary<string, object> freeze = EnsureSection(root, "freeze");
            freeze["enabled"] = opts.FreezeUpdates;

            string json = PrettyJson(ser.Serialize(root));
            File.WriteAllText(cfgPath, json, new UTF8Encoding(false));
        }

        public static void ReadThemeSettings(string installDir, out bool enabled, out string themeBg)
        {
            enabled = true;
            themeBg = "#f7f7f4";
            try
            {
                string cfgPath = System.IO.Path.Combine(installDir, "agarmor.config.json");
                if (!File.Exists(cfgPath)) return;
                JavaScriptSerializer ser = new JavaScriptSerializer();
                Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(File.ReadAllText(cfgPath, Encoding.UTF8));
                if (root != null && root.ContainsKey("watermark") && root["watermark"] is Dictionary<string, object>)
                {
                    Dictionary<string, object> w = (Dictionary<string, object>)root["watermark"];
                    if (w.ContainsKey("enabled") && w["enabled"] is bool) enabled = (bool)w["enabled"];
                    if (w.ContainsKey("bg") && w["bg"] != null)
                    {
                        string bg = w["bg"].ToString().Trim().ToLowerInvariant();
                        if (bg == "#0b1020" || bg == "#121417" || bg == "#f7f7f4" || bg == "#16191e") themeBg = bg;
                        else if (bg == "#e8f7ef" || bg == "#111a17" || bg == "#16261c" || bg == "#16241c" || bg == "#385b50" || bg == "#c5e2d0" || bg == "#22272f") themeBg = "#16191e";
                    }
                }
            }
            catch { }
        }

        public static int ReadProxyPort(string installDir, int fallbackPort)
        {
            try
            {
                string cfgPath = System.IO.Path.Combine(installDir, "agarmor.config.json");
                if (!File.Exists(cfgPath)) return fallbackPort;
                JavaScriptSerializer ser = new JavaScriptSerializer();
                Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(File.ReadAllText(cfgPath, Encoding.UTF8));
                if (root != null && root.ContainsKey("divert") && root["divert"] is Dictionary<string, object>)
                {
                    Dictionary<string, object> d = (Dictionary<string, object>)root["divert"];
                    if (d.ContainsKey("port") && d["port"] != null)
                    {
                        int p;
                        if (int.TryParse(d["port"].ToString(), out p) && p > 0 && p <= 65535) return p;
                    }
                }
            }
            catch { }
            return fallbackPort;
        }

        private static Dictionary<string, object> EnsureSection(Dictionary<string, object> root, string key)
        {
            if (root.ContainsKey(key) && root[key] is Dictionary<string, object>) return (Dictionary<string, object>)root[key];
            Dictionary<string, object> d = new Dictionary<string, object>();
            root[key] = d;
            return d;
        }

        private static string PrettyJson(string raw)
        {
            StringBuilder sb = new StringBuilder();
            int indent = 0;
            bool inStr = false;
            bool esc = false;
            for (int i = 0; i < raw.Length; i++)
            {
                char c = raw[i];
                if (inStr)
                {
                    sb.Append(c);
                    if (esc) esc = false;
                    else if (c == '\\') esc = true;
                    else if (c == '"') inStr = false;
                    continue;
                }
                if (c == '"') { inStr = true; sb.Append(c); }
                else if (c == '{' || c == '[') { sb.Append(c); sb.Append('\n'); indent++; sb.Append(' ', indent * 2); }
                else if (c == '}' || c == ']') { sb.Append('\n'); indent = Math.Max(0, indent - 1); sb.Append(' ', indent * 2); sb.Append(c); }
                else if (c == ',') { sb.Append(c); sb.Append('\n'); sb.Append(' ', indent * 2); }
                else if (c == ':') { sb.Append(": "); }
                else if (!char.IsWhiteSpace(c)) { sb.Append(c); }
            }
            sb.Append('\n');
            return sb.ToString();
        }

        public static void ConfigureStartupShortcut(string installDir, bool enabled, Action<string> log)
        {
            string startup = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
            string lnk = System.IO.Path.Combine(startup, "AgArmor-Proxy.lnk");
            string legacyLnk = System.IO.Path.Combine(startup, "Antigravity-Armor-Proxy.lnk");
            try { if (File.Exists(legacyLnk)) File.Delete(legacyLnk); } catch { }

            if (!enabled)
            {
                try { if (File.Exists(lnk)) File.Delete(lnk); } catch { }
                if (log != null) log("Autostart shortcut disabled.");
                return;
            }

            string vbs = System.IO.Path.Combine(installDir, "scripts", "win", "start-proxy-hidden.vbs");
            if (!File.Exists(vbs)) { if (log != null) log("start-proxy-hidden.vbs not found."); return; }

            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(shellType);
            try
            {
                object sc = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
                Type scType = sc.GetType();
                scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { "wscript.exe" });
                scType.InvokeMember("Arguments", BindingFlags.SetProperty, null, sc, new object[] { "\"" + vbs + "\"" });
                scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { installDir });
                scType.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "AgArmor silent local proxy" });
                scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
                if (log != null) log("Registered silent proxy autostart: " + lnk);
            }
            finally
            {
                try { System.Runtime.InteropServices.Marshal.ReleaseComObject(shell); } catch { }
            }
        }

        public static void StopAntigravityProcesses(Action<string> log)
        {
            string[] names = new string[] { "Antigravity", "language_server" };
            int killed = 0;
            for (int n = 0; n < names.Length; n++)
            {
                Process[] procs = Process.GetProcessesByName(names[n]);
                for (int i = 0; i < procs.Length; i++)
                {
                    try { procs[i].Kill(); procs[i].WaitForExit(3000); killed++; } catch { }
                    finally { procs[i].Dispose(); }
                }
            }
            if (killed > 0)
            {
                if (log != null) log("Stopped " + killed + " running Antigravity process(es).");
                Thread.Sleep(1000);
            }
        }

        public static int RunProcess(string fileName, string args, string workDir, out string stdout, out string stderr, Action<string> onLine)
        {
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = fileName;
            psi.Arguments = args;
            if (!string.IsNullOrEmpty(workDir) && Directory.Exists(workDir)) psi.WorkingDirectory = workDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;

            StringBuilder outBuf = new StringBuilder();
            StringBuilder errBuf = new StringBuilder();

            using (Process p = new Process())
            {
                p.StartInfo = psi;
                p.OutputDataReceived += delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    lock (outBuf) { outBuf.AppendLine(e.Data); }
                    if (onLine != null) onLine(e.Data);
                };
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    lock (errBuf) { errBuf.AppendLine(e.Data); }
                    if (onLine != null) onLine("[stderr] " + e.Data);
                };
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                p.WaitForExit();
                stdout = outBuf.ToString();
                stderr = errBuf.ToString();
                return p.ExitCode;
            }
        }

        public static string EnsureAgPatchExe(string installDir)
        {
            string baseDir = (!string.IsNullOrEmpty(installDir) && Directory.Exists(installDir))
                ? System.IO.Path.Combine(installDir, "tools")
                : System.IO.Path.Combine(System.IO.Path.GetTempPath(), "AgArmor");
            Directory.CreateDirectory(baseDir);
            string dest = System.IO.Path.Combine(baseDir, "agpatch.exe");
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream(Program.AgPatchResource))
            {
                if (stream == null) throw new InvalidOperationException("Embedded agpatch.exe not found.");
                bool needWrite = !File.Exists(dest);
                if (!needWrite)
                {
                    try { needWrite = (new FileInfo(dest).Length != stream.Length); } catch { needWrite = true; }
                }
                if (needWrite)
                {
                    using (FileStream fs = new FileStream(dest, FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        stream.CopyTo(fs);
                    }
                }
            }
            return dest;
        }

        private static string DictStr(Dictionary<string, object> d, string key)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null) return Convert.ToString(v, CultureInfo.InvariantCulture);
            return "";
        }

        private static int DictInt(Dictionary<string, object> d, string key)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                try { return Convert.ToInt32(v, CultureInfo.InvariantCulture); } catch { }
            }
            return 0;
        }

        private static bool DictBool(Dictionary<string, object> d, string key)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                try { return Convert.ToBoolean(v, CultureInfo.InvariantCulture); } catch { }
            }
            return false;
        }

        private static double DictDouble(Dictionary<string, object> d, string key)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                try { return Convert.ToDouble(v, CultureInfo.InvariantCulture); } catch { }
            }
            return 0.0;
        }

        public static AgPatchRunSummary ParseAgPatchJson(string stdout)
        {
            AgPatchRunSummary sum = new AgPatchRunSummary();
            if (string.IsNullOrEmpty(stdout)) return sum;
            string trimmed = stdout.Trim();
            int start = trimmed.IndexOf('{');
            int end = trimmed.LastIndexOf('}');
            if (start < 0 || end <= start) return sum;
            string json = trimmed.Substring(start, end - start + 1);
            try
            {
                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 8 * 1024 * 1024;
                Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(json);
                if (root == null) return sum;
                sum.Parsed = true;
                sum.Version = DictStr(root, "version");
                sum.ExitCode = DictInt(root, "exitCode");
                sum.ElapsedMs = DictDouble(root, "elapsedMs");
                object tObj;
                if (root.TryGetValue("targets", out tObj))
                {
                    IList list = tObj as IList;
                    if (list != null)
                    {
                        for (int i = 0; i < list.Count; i++)
                        {
                            Dictionary<string, object> td = list[i] as Dictionary<string, object>;
                            if (td == null) continue;
                            AgPatchTargetInfo ti = new AgPatchTargetInfo();
                            ti.Kind = DictStr(td, "targetKind");
                            ti.Path = DictStr(td, "path");
                            ti.Exists = DictBool(td, "exists");
                            ti.Engine = DictStr(td, "engine");
                            ti.Status = DictStr(td, "status");
                            ti.Message = DictStr(td, "message");
                            ti.StockCount = DictInt(td, "stockCount");
                            ti.PatchedCount = DictInt(td, "patchedCount");
                            ti.ExitCode = DictInt(td, "exitCode");
                            ti.BackupCreated = DictBool(td, "backupCreated");
                            ti.BackupPath = DictStr(td, "backupPath");
                            ti.ScanMs = DictDouble(td, "scanMs");
                            object bkObj;
                            if (td.TryGetValue("backups", out bkObj))
                            {
                                IList bkList = bkObj as IList;
                                if (bkList != null) ti.BackupCount = bkList.Count;
                            }
                            sum.Targets.Add(ti);
                        }
                    }
                }
            }
            catch { }
            return sum;
        }

        public static AgPatchRunSummary QueryAgPatchStatus(string installDir)
        {
            try
            {
                string exe = EnsureAgPatchExe(installDir);
                string o, e;
                RunProcess(exe, "--all --status --json", System.IO.Path.GetDirectoryName(exe), out o, out e, null);
                return ParseAgPatchJson(o);
            }
            catch
            {
                return new AgPatchRunSummary();
            }
        }
    }

    public class AgPatchTargetInfo
    {
        public string Kind;
        public string Path;
        public bool Exists;
        public string Engine;
        public string Status;
        public string Message;
        public int StockCount;
        public int PatchedCount;
        public int ExitCode;
        public bool BackupCreated;
        public string BackupPath;
        public double ScanMs;
        public int BackupCount;
    }

    public class AgPatchRunSummary
    {
        public bool Parsed;
        public string Version;
        public int ExitCode;
        public double ElapsedMs;
        public List<AgPatchTargetInfo> Targets = new List<AgPatchTargetInfo>();
    }

    public class MainWindow : Window
    {
        private sealed class JournalRecord
        {
            public string Kind;
            public string Title;
            public string Detail;
            public string Time;
        }

        private sealed class ChipState
        {
            public string Kind;
            public string Text;
            public ChipState(string kind, string text) { Kind = kind; Text = text; }
        }

        private bool _ru;
        private bool _busy;
        private readonly bool _previewMode;
        private int _activeTab; // 0 = Controls, 1 = Activity
        private bool _netExpanded;
        private bool _rawLogVisible;
        private double _progressRatio;
        private string _lastFooterStatus;
        private readonly List<JournalRecord> _journalRecords = new List<JournalRecord>();
        private ChipState _chipIdeState = new ChipState("idle", "...");
        private ChipState _chipNodeState = new ChipState("idle", "...");
        private ChipState _chipProxyState = new ChipState("idle", "...");
        private ChipState _chipAgPatchState = new ChipState("idle", "...");

        private TextBlock _lblSubtitle;
        private TextBlock _lblStatusIdeTitle, _lblStatusNodeTitle, _lblStatusProxyTitle, _lblStatusAgPatchTitle;
        private TextBlock _lblStatusIdeVal, _lblStatusNodeVal, _lblStatusProxyVal, _lblStatusAgPatchVal;
        private Ellipse _dotIde, _dotNode, _dotProxy, _dotAgPatch;
        private Button _btnAgPatch, _btnAgPatchRestore;
        private TextBlock _lblAgPatchBtn;

        private Button _tabCtrlBtn, _tabLogBtn, _langBtn;
        private Grid _ctrlPanel, _logPanel;

        private TextBlock _lblPathHeader;
        private TextBox _txtPath;
        private Button _btnBrowse;

        private TextBlock _lblOptionsHeader;
        private CheckBox _chkAutostart, _chkFreeze, _chkBadge, _chkDarkTheme, _chkComfortaaFont, _chkSafeSteps, _chkProxyOnly, _chkLaunch;
        private string _themeBg = "#f7f7f4";
        private Border _themeModeBar;
        private Button _btnThemeLight, _btnThemeDark, _btnThemeNeon, _btnThemeMint;
        private TextBlock _lblThemeLight, _lblThemeDark, _lblThemeNeon, _lblThemeMint;
        private TextBlock[] _optTitles = new TextBlock[8];
        private TextBlock[] _optDescs = new TextBlock[8];
        private Border[] _optHintBoxes = new Border[8];
        private bool[] _optHintOpen = new bool[8];
        private Button[] _optHintBtns = new Button[8];

        private TextBlock _lblNetHeader, _lblNetSummary;
        private System.Windows.Shapes.Path _netChevron;
        private RotateTransform _netChevronRot;
        private Border _netDrawer;
        private TextBlock _lblPort, _lblUpstream;
        private TextBox _txtPort, _txtUpstream;

        private ScrollViewer _feedScroll;
        private StackPanel _feedStack;
        private TextBlock _feedEmptyHint;
        private Border _rawLogCard;
        private TextBox _rawLogBox;
        private Button _btnToggleRaw, _btnCopyLog, _btnOpenDir;
        private StringBuilder _rawLogBuffer = new StringBuilder();
        private StringBuilder _humanLogBuffer = new StringBuilder();

        private Border _progressTrack, _progressFill;
        private TextBlock _lblFooterStatus;
        private Button _btnInstall, _btnVerify, _btnRestartProxy, _btnUninstall;

        public MainWindow(bool russian, bool previewMode, int startTab, int expandHint, string forcedTheme, bool expandNet)
        {
            _ru = russian;
            _previewMode = previewMode;

            bool savedEn = true;
            string savedBg = "#f7f7f4";
            if (!string.IsNullOrEmpty(forcedTheme))
            {
                savedBg = Theme.BgOfKind(forcedTheme);
            }
            else if (!previewMode)
            {
                CoreEngine.ReadThemeSettings(@"C:\Tools\AgArmor", out savedEn, out savedBg);
            }
            _themeBg = savedBg;
            Theme.ApplyPalette(_themeBg);

            Title = "AgArmor";
            Width = 916;
            Height = 724;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Foreground = Theme.TextPrimary;
            ResizeMode = ResizeMode.CanMinimize;
            FontFamily = Theme.UiFont;
            Resources[typeof(System.Windows.Controls.Primitives.ScrollBar)] = Theme.DarkScrollBarStyle();

            Content = BuildUi();
            if (!previewMode && string.IsNullOrEmpty(forcedTheme)) _chkDarkTheme.IsChecked = savedEn;
            UpdateThemePillVisual();
            ApplyLocale();
            SwitchTab(startTab, false);

            if (expandHint >= 0 && expandHint < 8)
            {
                ToggleHint(expandHint, false);
            }
            if (expandNet)
            {
                ToggleNetworkDrawer(false);
            }

            if (!previewMode)
            {
                Opacity = 0;
                Loaded += delegate
                {
                    DoubleAnimation fade = new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220));
                    fade.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
                    BeginAnimation(Window.OpacityProperty, fade);
                    RefreshEnvironmentAsync();
                };
            }
            else
            {
                SetChipState(0, "ok", "v2.42.0");
                SetChipState(1, "ok", "v26.14.0");
                SetChipState(2, "ok", _ru ? ":50100 Активен" : ":50100 Active");
                SetChipState(3, "ok", "IDE 2/2 · CLI 5/5");
                if (startTab == 1) PopulatePreviewActivity();
            }
        }

        private void PopulatePreviewActivity()
        {
            ClearJournal();
            AddJournalEntry("ok", _ru ? "Node.js готов" : "Node.js ready", _ru ? "Обнаружена среда Node.js v26.14.0" : "Detected Node.js v26.14.0", false);
            AddJournalEntry("ok", _ru ? "Antigravity найден" : "Antigravity detected", _ru ? "Установлена версия v2.42.0, профиль совместим" : "Found v2.42.0 with matching profile", false);
            AddJournalEntry("ok", _ru ? "Слои и тема применены" : "Layers & theme applied", _ru ? "Файлы обновлены, резервные копии сохранены" : "Patches applied cleanly with backups", false);
            AddJournalEntry("ok", _ru ? "Локальный прокси запущен" : "Local proxy running", _ru ? "Порт 50100 активен, тихий автозапуск включён" : "Port 50100 active, silent autostart enabled", false);
            AddJournalEntry("ok", _ru ? "Готово к работе" : "All set", _ru ? "Откройте новый чат (+) в Antigravity" : "Open a new conversation (+) in Antigravity", false);
        }

        public void SchedulePreviewCapture(string pngPath)
        {
            ShowInTaskbar = false;
            WindowStartupLocation = WindowStartupLocation.Manual;
            Left = -3000;
            Top = -3000;
            ContentRendered += delegate
            {
                try
                {
                    UpdateLayout();
                    double dpi = 144.0;
                    double scale = dpi / 96.0;
                    RenderTargetBitmap rtb = new RenderTargetBitmap(
                        (int)Math.Round(ActualWidth * scale),
                        (int)Math.Round(ActualHeight * scale),
                        dpi, dpi, PixelFormats.Pbgra32);
                    rtb.Render(this);

                    Directory.CreateDirectory(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(pngPath)));
                    PngBitmapEncoder enc = new PngBitmapEncoder();
                    enc.Frames.Add(BitmapFrame.Create(rtb));
                    using (FileStream fs = new FileStream(pngPath, FileMode.Create, FileAccess.Write))
                    {
                        enc.Save(fs);
                    }
                }
                finally
                {
                    Close();
                    Environment.Exit(0);
                }
            };
        }

        private UIElement BuildUi()
        {
            Grid shell = new Grid { Margin = new Thickness(16) };

            Border outer = new Border
            {
                CornerRadius = new CornerRadius(20),
                Background = Theme.WindowBackdropBrush(),
                BorderBrush = Theme.OuterBorderGradient(),
                BorderThickness = new Thickness(1.2),
                Effect = new DropShadowEffect
                {
                    Color = Theme.Hex(Theme.TWinShadow),
                    BlurRadius = 26,
                    ShadowDepth = 6,
                    Opacity = Theme.TWinShadowOpacity
                }
            };

            Grid layered = new Grid { ClipToBounds = true };
            layered.SizeChanged += delegate
            {
                if (layered.ActualWidth > 2 && layered.ActualHeight > 2)
                {
                    layered.Clip = new RectangleGeometry(new Rect(0, 0, layered.ActualWidth, layered.ActualHeight), 19, 19);
                }
            };

            // Subtle theme-coordinated ambient frosted orbs clipped smoothly inside the rounded window
            Canvas ambient = new Canvas { IsHitTestVisible = false };
            ambient.Children.Add(MakeOrb(-90, -110, 420, Theme.TOrb1));
            ambient.Children.Add(MakeOrb(540, 320, 380, Theme.TOrb2));
            ambient.Children.Add(MakeOrb(260, 40, 310, Theme.TOrb3));
            layered.Children.Add(ambient);

            Grid mainGrid = new Grid();
            mainGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(270) });
            mainGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            UIElement left = BuildSidebar();
            Grid.SetColumn(left, 0);
            mainGrid.Children.Add(left);

            UIElement right = BuildRightPane();
            Grid.SetColumn(right, 1);
            mainGrid.Children.Add(right);

            layered.Children.Add(mainGrid);
            outer.Child = layered;
            shell.Children.Add(outer);
            return shell;
        }

        private Ellipse MakeOrb(double x, double y, double size, string argbHex)
        {
            Color c = Theme.Hex(argbHex);
            Ellipse e = new Ellipse { Width = size, Height = size };
            RadialGradientBrush rg = new RadialGradientBrush();
            rg.GradientStops.Add(new GradientStop(c, 0.0));
            rg.GradientStops.Add(new GradientStop(Color.FromArgb(0, c.R, c.G, c.B), 1.0));
            rg.Freeze();
            e.Fill = rg;
            Canvas.SetLeft(e, x);
            Canvas.SetTop(e, y);
            return e;
        }

        private UIElement BuildSidebar()
        {
            Border side = new Border
            {
                Background = Theme.SidebarGradient(),
                BorderBrush = Theme.ShellBorder,
                BorderThickness = new Thickness(0, 0, 1, 0)
            };
            side.MouseLeftButtonDown += OnDragMove;

            Grid g = new Grid { Margin = new Thickness(22, 24, 22, 18) };
            g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            Grid hero = new Grid { Width = 168, Height = 152, HorizontalAlignment = HorizontalAlignment.Center };
            Ellipse halo = new Ellipse { Width = 148, Height = 148 };
            RadialGradientBrush rb = new RadialGradientBrush();
            rb.GradientStops.Add(new GradientStop(Theme.Hex(Theme.THalo1), 0.0));
            rb.GradientStops.Add(new GradientStop(Theme.Hex(Theme.THalo2), 0.55));
            rb.GradientStops.Add(new GradientStop(Theme.Hex(Theme.THalo3), 1.0));
            rb.Freeze();
            halo.Fill = rb;
            hero.Children.Add(halo);

            double spOp = Theme.TSparkOpacity;
            hero.Children.Add(MakeSparkle(16, 20, 9, Theme.TSpark1, spOp));
            hero.Children.Add(MakeSparkle(142, 28, 7, Theme.TSpark2, spOp));
            hero.Children.Add(MakeSparkle(146, 116, 10, Theme.TSpark3, spOp * 0.92));
            hero.Children.Add(MakeSparkle(12, 112, 6, Theme.TSpark4, spOp * 0.88));

            Border ring = new Border
            {
                Width = 122,
                Height = 122,
                CornerRadius = new CornerRadius(61),
                Padding = new Thickness(3),
                Background = Theme.AccentGradient(),
                Effect = new DropShadowEffect { Color = Theme.Hex(Theme.TRingShadow), BlurRadius = 18, ShadowDepth = 0, Opacity = Theme.TRingShadowOpacity }
            };
            Ellipse portrait = new Ellipse { Width = 116, Height = 116 };
            BitmapImage bmp = LoadAvatarBitmap();
            if (bmp != null)
            {
                ImageBrush ib = new ImageBrush(bmp) { Stretch = Stretch.UniformToFill };
                RenderOptions.SetBitmapScalingMode(ib, BitmapScalingMode.HighQuality);
                portrait.Fill = ib;
            }
            else portrait.Fill = Theme.BgCard;
            ring.Child = portrait;
            hero.Children.Add(ring);
            Grid.SetRow(hero, 0);
            g.Children.Add(hero);

            StackPanel titleBox = new StackPanel { Margin = new Thickness(0, 8, 0, 18), HorizontalAlignment = HorizontalAlignment.Center };
            StackPanel titleRow = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center };
            titleRow.Children.Add(new TextBlock
            {
                Text = "AgArmor",
                FontSize = 22,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.ShellTextPrimary
            });
            titleRow.Children.Add(new Border
            {
                Background = Theme.Chrome,
                BorderBrush = Theme.ChromeBorder,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(8),
                Padding = new Thickness(7, 2, 7, 2),
                Margin = new Thickness(8, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center,
                Child = new TextBlock { Text = "v" + Program.AppVersion, FontSize = 10.5, FontWeight = FontWeights.SemiBold, Foreground = Theme.AccentIce }
            });
            titleBox.Children.Add(titleRow);

            _lblSubtitle = new TextBlock
            {
                FontSize = 11.5,
                Foreground = Theme.ShellTextSecondary,
                TextAlignment = TextAlignment.Center,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 5, 0, 0)
            };
            titleBox.Children.Add(_lblSubtitle);
            Grid.SetRow(titleBox, 1);
            g.Children.Add(titleBox);

            StackPanel chips = new StackPanel { VerticalAlignment = VerticalAlignment.Top };
            chips.Children.Add(MakeStatusCard(out _dotIde, out _lblStatusIdeTitle, out _lblStatusIdeVal));
            chips.Children.Add(MakeStatusCard(out _dotNode, out _lblStatusNodeTitle, out _lblStatusNodeVal));
            chips.Children.Add(MakeStatusCard(out _dotProxy, out _lblStatusProxyTitle, out _lblStatusProxyVal));
            chips.Children.Add(MakeStatusCard(out _dotAgPatch, out _lblStatusAgPatchTitle, out _lblStatusAgPatchVal));

            Grid agRow = new Grid { Margin = new Thickness(0, 6, 0, 0) };
            agRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            agRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(6) });
            agRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(36) });

            StackPanel agBtnContent = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };
            System.Windows.Shapes.Path agIcon = new System.Windows.Shapes.Path
            {
                Data = Geometry.Parse("M 6,1 L 11,3.2 V 6.8 C 11,9.6 8.9,11.6 6,12.6 C 3.1,11.6 1,9.6 1,6.8 V 3.2 Z"),
                Stroke = Theme.AccentIce,
                StrokeThickness = 1.4,
                Fill = Theme.IconFill,
                Width = 12,
                Height = 13,
                Stretch = Stretch.Uniform,
                Margin = new Thickness(0, 0, 7, 0),
                VerticalAlignment = VerticalAlignment.Center
            };
            _lblAgPatchBtn = new TextBlock
            {
                FontSize = 11.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = Theme.TextPrimary,
                VerticalAlignment = VerticalAlignment.Center
            };
            agBtnContent.Children.Add(agIcon);
            agBtnContent.Children.Add(_lblAgPatchBtn);

            _btnAgPatch = new Button
            {
                Template = Theme.PillButtonTemplate("secondary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(10, 9, 10, 9),
                Content = agBtnContent
            };
            _btnAgPatch.Click += delegate { StartAgPatchAction(); };

            System.Windows.Shapes.Path undoIcon = new System.Windows.Shapes.Path
            {
                Data = Geometry.Parse("M 3,6 A 4.5,4.5 0 1 1 4.2,9.2 M 3,2.5 V 6 H 6.5"),
                Stroke = Theme.DangerFg,
                StrokeThickness = 1.5,
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round,
                StrokeLineJoin = PenLineJoin.Round,
                Width = 13,
                Height = 13,
                Stretch = Stretch.Uniform,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };
            _btnAgPatchRestore = new Button
            {
                Template = Theme.PillButtonTemplate("danger"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(6, 9, 6, 9),
                Content = undoIcon
            };
            _btnAgPatchRestore.Click += delegate { StartAgPatchRestoreAction(); };

            Grid.SetColumn(_btnAgPatch, 0);
            Grid.SetColumn(_btnAgPatchRestore, 2);
            agRow.Children.Add(_btnAgPatch);
            agRow.Children.Add(_btnAgPatchRestore);
            chips.Children.Add(agRow);

            Grid.SetRow(chips, 2);
            g.Children.Add(chips);

            Button linkBtn = new Button
            {
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                Template = Theme.GhostButtonTemplate(Theme.TShellHover, 9),
                Cursor = Cursors.Hand,
                Padding = new Thickness(10, 6, 10, 6),
                HorizontalAlignment = HorizontalAlignment.Center,
                Content = new TextBlock { Text = "github.com/BlackPure/AgArmor", FontSize = 10.5, Foreground = Theme.ShellTextMuted }
            };
            linkBtn.Click += delegate { try { Process.Start(new ProcessStartInfo(Program.RepoUrl) { UseShellExecute = true }); } catch { } };
            Grid.SetRow(linkBtn, 3);
            g.Children.Add(linkBtn);

            side.Child = g;
            return side;
        }

        private UIElement MakeSparkle(double x, double y, double size, string hex, double opacity)
        {
            System.Windows.Shapes.Path star = new System.Windows.Shapes.Path();
            star.Data = Geometry.Parse("M 0,-1 L 0.25,-0.25 L 1,0 L 0.25,0.25 L 0,1 L -0.25,0.25 L -1,0 L -0.25,-0.25 Z");
            star.Fill = Theme.Brush(hex);
            star.Opacity = opacity;
            star.Width = size;
            star.Height = size;
            star.Stretch = Stretch.Fill;
            star.HorizontalAlignment = HorizontalAlignment.Left;
            star.VerticalAlignment = VerticalAlignment.Top;
            star.Margin = new Thickness(x, y, 0, 0);
            return star;
        }

        private Border MakeStatusCard(out Ellipse dot, out TextBlock title, out TextBlock val)
        {
            Border b = new Border
            {
                Background = Theme.SoftCard,
                BorderBrush = Theme.GlassBorderBrush(),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(12),
                Padding = new Thickness(12, 9, 12, 9),
                Margin = new Thickness(0, 0, 0, 9)
            };
            Grid row = new Grid();
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            dot = new Ellipse { Width = 8, Height = 8, Fill = Theme.StatusIdle, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 9, 0) };
            title = new TextBlock { FontSize = 11, Foreground = Theme.TextSecondary, VerticalAlignment = VerticalAlignment.Center };
            val = new TextBlock { Text = "...", FontSize = 11, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextPrimary, VerticalAlignment = VerticalAlignment.Center };
            Grid.SetColumn(dot, 0);
            Grid.SetColumn(title, 1);
            Grid.SetColumn(val, 2);
            row.Children.Add(dot);
            row.Children.Add(title);
            row.Children.Add(val);
            b.Child = row;
            return b;
        }

        private UIElement BuildRightPane()
        {
            Grid right = new Grid { Margin = new Thickness(22, 16, 22, 18) };
            right.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            right.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            right.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            // Top bar (draggable)
            Grid topBar = new Grid { Background = Brushes.Transparent, Margin = new Thickness(0, 0, 0, 14) };
            topBar.MouseLeftButtonDown += OnDragMove;
            topBar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            topBar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            topBar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            Border tabShell = new Border
            {
                Background = Theme.SoftCard2,
                BorderBrush = Theme.BorderSoft,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(11),
                Padding = new Thickness(3)
            };
            StackPanel tabs = new StackPanel { Orientation = Orientation.Horizontal };
            _tabCtrlBtn = MakeTabButton(0);
            _tabLogBtn = MakeTabButton(1);
            tabs.Children.Add(_tabCtrlBtn);
            tabs.Children.Add(_tabLogBtn);
            tabShell.Child = tabs;
            Grid.SetColumn(tabShell, 0);
            topBar.Children.Add(tabShell);

            StackPanel winCtrls = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            _langBtn = new Button
            {
                Background = Theme.BtnSoft,
                BorderBrush = Theme.BtnSoftBorder,
                BorderThickness = new Thickness(1),
                Template = Theme.GhostButtonTemplate(Theme.TBtnSoftHover, 9),
                Cursor = Cursors.Hand,
                Padding = new Thickness(10, 4, 10, 4),
                Margin = new Thickness(0, 0, 8, 0),
                Content = new TextBlock { Text = "EN | RU", FontSize = 11, FontWeight = FontWeights.SemiBold, Foreground = Theme.AccentIce }
            };
            _langBtn.Click += delegate { _ru = !_ru; ApplyLocale(); };

            Button minBtn = new Button
            {
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                Template = Theme.GhostButtonTemplate(Theme.TShellHover, 8),
                Cursor = Cursors.Hand,
                Width = 30,
                Height = 28,
                Margin = new Thickness(0, 0, 4, 0),
                Content = Theme.VectorIcon("M 0,0 L 10,0", 10, Theme.ShellTextSecondary, 1.6)
            };
            minBtn.Click += delegate { WindowState = WindowState.Minimized; };

            Button closeBtn = new Button
            {
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                Foreground = Theme.ShellTextPrimary,
                Template = Theme.CloseButtonTemplate(),
                Cursor = Cursors.Hand,
                Width = 30,
                Height = 28
            };
            closeBtn.Click += delegate { Close(); };

            winCtrls.Children.Add(_langBtn);
            winCtrls.Children.Add(minBtn);
            winCtrls.Children.Add(closeBtn);
            Grid.SetColumn(winCtrls, 2);
            topBar.Children.Add(winCtrls);

            Grid.SetRow(topBar, 0);
            right.Children.Add(topBar);

            Grid body = new Grid();
            _ctrlPanel = BuildControlsTab();
            _logPanel = BuildJournalTab();
            body.Children.Add(_ctrlPanel);
            body.Children.Add(_logPanel);
            Grid.SetRow(body, 1);
            right.Children.Add(body);

            UIElement dock = BuildBottomDock();
            Grid.SetRow(dock, 2);
            right.Children.Add(dock);

            return right;
        }

        private Button MakeTabButton(int index)
        {
            Button b = new Button
            {
                Cursor = Cursors.Hand,
                BorderThickness = new Thickness(0),
                Padding = new Thickness(15, 5, 15, 5),
                Template = Theme.TabButtonTemplate(false),
                Content = new TextBlock { FontSize = 12, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextSecondary }
            };
            b.Click += delegate { SwitchTab(index, true); };
            return b;
        }

        private Grid BuildControlsTab()
        {
            Grid g = new Grid { RenderTransform = new TranslateTransform(0, 0) };
            ScrollViewer sv = new ScrollViewer
            {
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled
            };
            StackPanel stack = new StackPanel();

            // 1. Directory card
            Border pathCard = MakeCard();
            StackPanel pc = new StackPanel();
            _lblPathHeader = MakeSectionLabel();
            pc.Children.Add(_lblPathHeader);

            Grid pathRow = new Grid { Margin = new Thickness(0, 7, 0, 0) };
            pathRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            pathRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            _txtPath = MakeTextBox(@"C:\Tools\AgArmor");
            _btnBrowse = new Button
            {
                Template = Theme.PillButtonTemplate("secondary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(14, 7, 14, 7),
                Margin = new Thickness(8, 0, 0, 0),
                Content = new TextBlock { FontSize = 11.5, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextPrimary }
            };
            _btnBrowse.Click += OnBrowseFolder;

            Grid.SetColumn(_txtPath, 0);
            Grid.SetColumn(_btnBrowse, 1);
            pathRow.Children.Add(_txtPath);
            pathRow.Children.Add(_btnBrowse);
            pc.Children.Add(pathRow);
            pathCard.Child = pc;
            stack.Children.Add(pathCard);

            // 2. Clean options card with collapsible (?) hints
            Border optCard = MakeCard();
            StackPanel oc = new StackPanel();
            _lblOptionsHeader = MakeSectionLabel();
            _lblOptionsHeader.Margin = new Thickness(0, 0, 0, 4);
            oc.Children.Add(_lblOptionsHeader);

            _chkAutostart = AddOptionRow(oc, 0, true);
            _chkFreeze = AddOptionRow(oc, 1, true);
            _chkBadge = AddOptionRow(oc, 2, true);
            _chkDarkTheme = AddOptionRow(oc, 3, true);
            AttachThemeModePill(oc, 3);
            _chkComfortaaFont = AddOptionRow(oc, 4, true);
            _chkSafeSteps = AddOptionRow(oc, 5, false);
            _chkProxyOnly = AddOptionRow(oc, 6, false);
            _chkLaunch = AddOptionRow(oc, 7, true);

            optCard.Child = oc;
            stack.Children.Add(optCard);

            // 3. Collapsible Network & Proxy drawer (clean by default)
            Border netCard = MakeCard();
            netCard.Margin = new Thickness(0, 0, 0, 2);
            StackPanel nc = new StackPanel();

            Grid netHead = new Grid { Background = Brushes.Transparent, Cursor = Cursors.Hand };
            netHead.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            netHead.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            netHead.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            _lblNetHeader = MakeSectionLabel();
            _lblNetHeader.VerticalAlignment = VerticalAlignment.Center;
            _lblNetSummary = new TextBlock
            {
                FontSize = 11,
                Foreground = Theme.TextMuted,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(10, 0, 0, 0)
            };
            _netChevronRot = new RotateTransform(0);
            _netChevron = Theme.VectorIcon("M 0,0 L 5,5 L 0,10", 9, Theme.TextSecondary, 1.8);
            _netChevron.RenderTransformOrigin = new Point(0.5, 0.5);
            _netChevron.RenderTransform = _netChevronRot;

            Grid.SetColumn(_lblNetHeader, 0);
            Grid.SetColumn(_lblNetSummary, 1);
            Grid.SetColumn(_netChevron, 2);
            netHead.Children.Add(_lblNetHeader);
            netHead.Children.Add(_lblNetSummary);
            netHead.Children.Add(_netChevron);
            netHead.MouseLeftButtonUp += delegate { ToggleNetworkDrawer(true); };
            nc.Children.Add(netHead);

            _netDrawer = new Border
            {
                MaxHeight = 0,
                Opacity = 0,
                ClipToBounds = true,
                Margin = new Thickness(0)
            };
            Grid netRow = new Grid { Margin = new Thickness(0, 10, 0, 2) };
            netRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(140) });
            netRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(12) });
            netRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            StackPanel pCol = new StackPanel();
            _lblPort = new TextBlock { FontSize = 11, Foreground = Theme.TextMuted, Margin = new Thickness(0, 0, 0, 4) };
            _txtPort = MakeTextBox("50100");
            _txtPort.TextChanged += delegate { UpdateNetSummary(); };
            pCol.Children.Add(_lblPort);
            pCol.Children.Add(_txtPort);
            Grid.SetColumn(pCol, 0);
            netRow.Children.Add(pCol);

            StackPanel uCol = new StackPanel();
            _lblUpstream = new TextBlock { FontSize = 11, Foreground = Theme.TextMuted, Margin = new Thickness(0, 0, 0, 4) };
            _txtUpstream = MakeTextBox("");
            uCol.Children.Add(_lblUpstream);
            uCol.Children.Add(_txtUpstream);
            Grid.SetColumn(uCol, 2);
            netRow.Children.Add(uCol);

            _netDrawer.Child = netRow;
            nc.Children.Add(_netDrawer);
            netCard.Child = nc;
            stack.Children.Add(netCard);

            sv.Content = stack;
            g.Children.Add(sv);
            return g;
        }

        private CheckBox AddOptionRow(StackPanel parent, int idx, bool defaultOn)
        {
            StackPanel container = new StackPanel { Margin = new Thickness(0, idx == 0 ? 4 : 6, 0, 0) };

            Grid row = new Grid { MinHeight = 30 };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            _optTitles[idx] = new TextBlock
            {
                FontSize = 12.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = Theme.TextPrimary,
                VerticalAlignment = VerticalAlignment.Center,
                Cursor = Cursors.Hand
            };
            int captured = idx;
            _optTitles[idx].MouseLeftButtonUp += delegate { ToggleHint(captured, true); };

            Button infoBtn = new Button
            {
                Width = 20,
                Height = 20,
                Margin = new Thickness(8, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center,
                Cursor = Cursors.Hand,
                Background = Theme.RowBg,
                BorderBrush = Theme.RowBorder,
                BorderThickness = new Thickness(1),
                Template = Theme.GhostButtonTemplate(Theme.THover, 10),
                Content = new TextBlock
                {
                    Text = "?",
                    FontSize = 10.5,
                    FontWeight = FontWeights.Bold,
                    Foreground = Theme.HelpIconFg,
                    Margin = new Thickness(0, 0, 0, 0.5)
                }
            };
            infoBtn.Click += delegate { ToggleHint(captured, true); };
            _optHintBtns[idx] = infoBtn;

            CheckBox cb = new CheckBox
            {
                IsChecked = defaultOn,
                Template = Theme.ToggleBaseTemplate(),
                VerticalAlignment = VerticalAlignment.Center
            };
            cb.Loaded += delegate { SyncToggleVisual(cb, false); };
            cb.Checked += delegate { SyncToggleVisual(cb, true); };
            cb.Unchecked += delegate { SyncToggleVisual(cb, true); };

            Grid.SetColumn(_optTitles[idx], 0);
            Grid.SetColumn(infoBtn, 1);
            Grid.SetColumn(cb, 3);
            row.Children.Add(_optTitles[idx]);
            row.Children.Add(infoBtn);
            row.Children.Add(cb);
            container.Children.Add(row);

            Border hintBox = new Border
            {
                MaxHeight = 0,
                Opacity = 0,
                ClipToBounds = true,
                Background = Theme.InputDeep,
                BorderBrush = Theme.InputDeepBorder,
                BorderThickness = new Thickness(0),
                CornerRadius = new CornerRadius(9),
                Padding = new Thickness(10, 0, 10, 0),
                Margin = new Thickness(0)
            };
            _optDescs[idx] = new TextBlock
            {
                FontSize = 11,
                Foreground = Theme.InputMutedFg,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 6, 0, 6)
            };
            hintBox.Child = _optDescs[idx];
            _optHintBoxes[idx] = hintBox;
            container.Children.Add(hintBox);

            parent.Children.Add(container);
            return cb;
        }

        private void AttachThemeModePill(StackPanel oc, int optIdx)
        {
            int childIdx = optIdx + 1;
            if (oc == null || childIdx < 0 || childIdx >= oc.Children.Count) return;
            StackPanel container = oc.Children[childIdx] as StackPanel;
            if (container == null || container.Children.Count == 0) return;
            Grid row = container.Children[0] as Grid;
            if (row == null) return;

            _themeModeBar = new Border
            {
                Background = Theme.PanelDeep,
                BorderBrush = Theme.PanelDeepBorder,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(9),
                Padding = new Thickness(2),
                HorizontalAlignment = HorizontalAlignment.Right,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(8, 0, 10, 0)
            };
            StackPanel pills = new StackPanel { Orientation = Orientation.Horizontal };

            _btnThemeLight = MakeThemeSegment(Theme.Brush("#F7F7F4"), "#8A867D", out _lblThemeLight);
            _btnThemeLight.Click += delegate { SelectTheme("#f7f7f4"); };

            _btnThemeDark = MakeThemeSegment(Theme.Brush("#1B1F24"), "#9BA6B2", out _lblThemeDark);
            _btnThemeDark.Click += delegate { SelectTheme("#121417"); };

            LinearGradientBrush neonDot = new LinearGradientBrush();
            neonDot.StartPoint = new Point(0, 0);
            neonDot.EndPoint = new Point(1, 1);
            neonDot.GradientStops.Add(new GradientStop(Theme.Hex("#7DA6FF"), 0.0));
            neonDot.GradientStops.Add(new GradientStop(Theme.Hex("#AE9AFF"), 0.52));
            neonDot.GradientStops.Add(new GradientStop(Theme.Hex("#EC9EC4"), 1.0));
            neonDot.Freeze();
            _btnThemeNeon = MakeThemeSegment(neonDot, "#6C8CE8", out _lblThemeNeon);
            _btnThemeNeon.Click += delegate { SelectTheme("#0b1020"); };

            _btnThemeMint = MakeThemeSegment(Theme.Brush("#CDE8D7"), "#577E67", out _lblThemeMint);
            _btnThemeMint.Click += delegate { SelectTheme("#16191e"); };

            pills.Children.Add(_btnThemeLight);
            pills.Children.Add(_btnThemeDark);
            pills.Children.Add(_btnThemeNeon);
            pills.Children.Add(_btnThemeMint);
            _themeModeBar.Child = pills;
            Grid.SetColumn(_themeModeBar, 2);
            row.Children.Add(_themeModeBar);

            _chkDarkTheme.Checked += delegate { UpdateThemePillVisual(); };
            _chkDarkTheme.Unchecked += delegate { UpdateThemePillVisual(); };
            UpdateThemePillVisual();
        }

        private Button MakeThemeSegment(Brush swatchBrush, string ringHex, out TextBlock lbl)
        {
            StackPanel sp = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            Ellipse dot = new Ellipse
            {
                Width = 8,
                Height = 8,
                Fill = swatchBrush,
                Stroke = Theme.Brush(ringHex),
                StrokeThickness = 1,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 5, 0)
            };
            lbl = new TextBlock { FontSize = 10, FontWeight = FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center };
            sp.Children.Add(dot);
            sp.Children.Add(lbl);
            return new Button
            {
                Cursor = Cursors.Hand,
                BorderThickness = new Thickness(0),
                Padding = new Thickness(7, 3, 7, 3),
                Template = Theme.ThemeSegmentTemplate(false),
                Content = sp
            };
        }

        private void SelectTheme(string bg)
        {
            // Preserve live control values, hints, drawer, journal, progress and status chips across palette switch
            string savedPath = _txtPath != null ? _txtPath.Text : @"C:\Tools\AgArmor";
            string savedPort = _txtPort != null ? _txtPort.Text : "50100";
            string savedUpstream = _txtUpstream != null ? _txtUpstream.Text : "";
            bool sAuto = _chkAutostart == null || _chkAutostart.IsChecked == true;
            bool sFreeze = _chkFreeze == null || _chkFreeze.IsChecked == true;
            bool sBadge = _chkBadge == null || _chkBadge.IsChecked == true;
            bool sFont = _chkComfortaaFont == null || _chkComfortaaFont.IsChecked == true;
            bool sSteps = _chkSafeSteps != null && _chkSafeSteps.IsChecked == true;
            bool sProxyOnly = _chkProxyOnly != null && _chkProxyOnly.IsChecked == true;
            bool sLaunch = _chkLaunch == null || _chkLaunch.IsChecked == true;
            bool savedNet = _netExpanded;
            bool savedRaw = _rawLogVisible;
            bool[] savedHints = new bool[8];
            for (int hi = 0; hi < 8; hi++) savedHints[hi] = _optHintOpen[hi];

            _themeBg = Theme.BgOfKind(bg);
            Theme.ApplyPalette(_themeBg);
            Foreground = Theme.TextPrimary;
            Resources[typeof(System.Windows.Controls.Primitives.ScrollBar)] = Theme.DarkScrollBarStyle();

            _netExpanded = false;
            for (int hi = 0; hi < 8; hi++) _optHintOpen[hi] = false;

            Content = BuildUi();

            if (_txtPath != null) _txtPath.Text = savedPath;
            if (_txtPort != null) _txtPort.Text = savedPort;
            if (_txtUpstream != null) _txtUpstream.Text = savedUpstream;
            if (_chkAutostart != null) _chkAutostart.IsChecked = sAuto;
            if (_chkFreeze != null) _chkFreeze.IsChecked = sFreeze;
            if (_chkBadge != null) _chkBadge.IsChecked = sBadge;
            if (_chkDarkTheme != null) _chkDarkTheme.IsChecked = true;
            if (_chkComfortaaFont != null) _chkComfortaaFont.IsChecked = sFont;
            if (_chkSafeSteps != null) _chkSafeSteps.IsChecked = sSteps;
            if (_chkProxyOnly != null) _chkProxyOnly.IsChecked = sProxyOnly;
            if (_chkLaunch != null) _chkLaunch.IsChecked = sLaunch;

            UpdateThemePillVisual();
            ApplyLocale();
            SwitchTab(_activeTab, false);

            for (int hi = 0; hi < 8; hi++)
            {
                if (savedHints[hi]) ToggleHint(hi, false);
            }
            if (savedNet) ToggleNetworkDrawer(false);

            RestoreSidebarChips();
            RebuildJournalVisuals();
            if (_rawLogBox != null)
            {
                lock (_rawLogBuffer) { _rawLogBox.Text = _rawLogBuffer.ToString(); }
            }
            _rawLogVisible = savedRaw;
            if (_rawLogCard != null) _rawLogCard.Visibility = _rawLogVisible ? Visibility.Visible : Visibility.Collapsed;
            UpdateRawToggleLabel();
            if (!string.IsNullOrEmpty(_lastFooterStatus) && _lblFooterStatus != null) _lblFooterStatus.Text = _lastFooterStatus;
            if (_progressRatio > 0.0) SetProgress(_progressRatio, null);
            if (_busy) SetBusy(true);

            ApplyThemeLive();
        }

        // v2.3.12: picking a theme immediately persists watermark.bg and re-skins Agy
        // (re-injects the badge into app.asar for the next start, and pushes it live via CDP when available).
        private void ApplyThemeLive()
        {
            try
            {
                AppOptions opts = ReadOptions();
                string dir = opts.InstallDir;
                string cliFile = System.IO.Path.Combine(dir, "bin", "agarmor.mjs");
                if (!File.Exists(cliFile)) return;
                CoreEngine.ApplyConfig(dir, opts);
                if (_busy) return;
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try
                    {
                        string cli = "\"" + cliFile + "\"";
                        string o, e;
                        CoreEngine.RunProcess("node", cli + " install --layer=ide --apply --force", dir, out o, out e, null);
                        CoreEngine.RunProcess("node", cli + " badge push", dir, out o, out e, null);
                    }
                    catch { }
                });
            }
            catch { }
        }

        private void UpdateThemePillVisual()
        {
            if (_btnThemeLight == null || _btnThemeDark == null) return;
            string kind = Theme.KindOf(_themeBg);
            bool on = (_chkDarkTheme != null && _chkDarkTheme.IsChecked == true);
            if (_themeModeBar != null) _themeModeBar.Opacity = on ? 1.0 : 0.45;
            ApplyThemeSegmentVisual(_btnThemeLight, _lblThemeLight, kind == "light");
            ApplyThemeSegmentVisual(_btnThemeDark, _lblThemeDark, kind == "dark");
            ApplyThemeSegmentVisual(_btnThemeNeon, _lblThemeNeon, kind == "neon");
            ApplyThemeSegmentVisual(_btnThemeMint, _lblThemeMint, kind == "mint");
        }

        private void ApplyThemeSegmentVisual(Button btn, TextBlock lbl, bool active)
        {
            if (btn == null || lbl == null) return;
            btn.Template = Theme.ThemeSegmentTemplate(active);
            lbl.Foreground = active ? Theme.TabActiveFg : Theme.TabInactiveFg;
            lbl.FontWeight = active ? FontWeights.Bold : FontWeights.SemiBold;
        }

        private void SyncToggleVisual(CheckBox cb, bool animate)
        {
            if (cb == null || cb.Template == null) return;
            Border trackOn = cb.Template.FindName("TrackOn", cb) as Border;
            Ellipse knob = cb.Template.FindName("Knob", cb) as Ellipse;
            if (trackOn == null || knob == null) return;
            TranslateTransform tt = knob.RenderTransform as TranslateTransform;
            if (tt == null) { tt = new TranslateTransform(0, 0); knob.RenderTransform = tt; }
            bool on = cb.IsChecked == true;
            double targetX = on ? 20.0 : 0.0;
            double targetOp = on ? 1.0 : 0.0;
            knob.Fill = on ? Theme.KnobOn : Theme.KnobOff;
            if (!animate || _previewMode)
            {
                tt.BeginAnimation(TranslateTransform.XProperty, null);
                trackOn.BeginAnimation(UIElement.OpacityProperty, null);
                tt.X = targetX;
                trackOn.Opacity = targetOp;
                return;
            }
            Duration dur = TimeSpan.FromMilliseconds(180);
            CubicEase ease = new CubicEase { EasingMode = EasingMode.EaseOut };
            tt.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(targetX, dur) { EasingFunction = ease });
            trackOn.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(targetOp, dur) { EasingFunction = ease });
        }

        private void ToggleHint(int idx, bool animate)
        {
            bool open = !_optHintOpen[idx];
            _optHintOpen[idx] = open;
            Border box = _optHintBoxes[idx];
            box.BorderThickness = open ? new Thickness(1) : new Thickness(0);
            box.Margin = open ? new Thickness(0, 5, 0, 2) : new Thickness(0);
            _optHintBtns[idx].Background = open ? Theme.RowOpen : Theme.RowBg;
            TextBlock qLbl = _optHintBtns[idx].Content as TextBlock;
            if (qLbl != null) qLbl.Foreground = open ? Theme.RowOpenFg : Theme.HelpIconFg;

            if (!animate)
            {
                box.MaxHeight = open ? 64 : 0;
                box.Opacity = open ? 1 : 0;
                return;
            }
            Duration dur = TimeSpan.FromMilliseconds(200);
            CubicEase ease = new CubicEase { EasingMode = EasingMode.EaseOut };
            box.BeginAnimation(FrameworkElement.MaxHeightProperty, new DoubleAnimation(open ? 64 : 0, dur) { EasingFunction = ease });
            box.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(open ? 1 : 0, dur) { EasingFunction = ease });
        }

        private void ToggleNetworkDrawer(bool animate)
        {
            _netExpanded = !_netExpanded;
            if (!animate)
            {
                _netDrawer.MaxHeight = _netExpanded ? 80 : 0;
                _netDrawer.Opacity = _netExpanded ? 1 : 0;
                _netChevronRot.Angle = _netExpanded ? 90 : 0;
                return;
            }
            Duration dur = TimeSpan.FromMilliseconds(210);
            CubicEase ease = new CubicEase { EasingMode = EasingMode.EaseOut };
            _netDrawer.BeginAnimation(FrameworkElement.MaxHeightProperty, new DoubleAnimation(_netExpanded ? 80 : 0, dur) { EasingFunction = ease });
            _netDrawer.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(_netExpanded ? 1 : 0, dur) { EasingFunction = ease });
            _netChevronRot.BeginAnimation(RotateTransform.AngleProperty, new DoubleAnimation(_netExpanded ? 90 : 0, dur) { EasingFunction = ease });
        }

        private void UpdateNetSummary()
        {
            if (_lblNetSummary == null) return;
            string p = (_txtPort != null && !string.IsNullOrWhiteSpace(_txtPort.Text)) ? _txtPort.Text.Trim() : "50100";
            _lblNetSummary.Text = ":" + p;
        }

        private Grid BuildJournalTab()
        {
            Grid g = new Grid { RenderTransform = new TranslateTransform(0, 0) };
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            Grid viewHost = new Grid();

            // Human-friendly step feed
            Border feedCard = MakeCard();
            feedCard.Margin = new Thickness(0);
            feedCard.Padding = new Thickness(12, 10, 12, 10);
            Grid feedInner = new Grid();

            _feedScroll = new ScrollViewer
            {
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled
            };
            _feedStack = new StackPanel();
            _feedScroll.Content = _feedStack;

            _feedEmptyHint = new TextBlock
            {
                FontSize = 12,
                Foreground = Theme.TextMuted,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
                TextAlignment = TextAlignment.Center,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(24)
            };

            feedInner.Children.Add(_feedScroll);
            feedInner.Children.Add(_feedEmptyHint);
            feedCard.Child = feedInner;
            viewHost.Children.Add(feedCard);

            // Optional raw developer log (hidden by default)
            _rawLogCard = new Border
            {
                Visibility = Visibility.Collapsed,
                Background = Theme.BgTerminal,
                BorderBrush = Theme.BorderSoft,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(14),
                Padding = new Thickness(10)
            };
            _rawLogBox = new TextBox
            {
                IsReadOnly = true,
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                Foreground = Theme.ChipText,
                FontFamily = Theme.MonoFont,
                FontSize = 11,
                TextWrapping = TextWrapping.Wrap,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                AcceptsReturn = true
            };
            _rawLogCard.Child = _rawLogBox;
            viewHost.Children.Add(_rawLogCard);

            Grid.SetRow(viewHost, 0);
            g.Children.Add(viewHost);

            // Journal toolbar
            Grid tools = new Grid { Margin = new Thickness(0, 9, 0, 0) };
            tools.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            tools.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            tools.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            _btnToggleRaw = new Button
            {
                Template = Theme.PillButtonTemplate("secondary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(12, 6, 12, 6),
                Content = new TextBlock { FontSize = 11, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextSecondary }
            };
            _btnToggleRaw.Click += delegate
            {
                _rawLogVisible = !_rawLogVisible;
                _rawLogCard.Visibility = _rawLogVisible ? Visibility.Visible : Visibility.Collapsed;
                UpdateRawToggleLabel();
            };

            StackPanel rightTools = new StackPanel { Orientation = Orientation.Horizontal };
            _btnCopyLog = new Button
            {
                Template = Theme.PillButtonTemplate("secondary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(12, 6, 12, 6),
                Margin = new Thickness(0, 0, 8, 0),
                Content = new TextBlock { FontSize = 11, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextPrimary }
            };
            _btnCopyLog.Click += delegate
            {
                try
                {
                    string txt = _rawLogVisible ? _rawLogBuffer.ToString() : (_humanLogBuffer.Length > 0 ? _humanLogBuffer.ToString() : _rawLogBuffer.ToString());
                    Clipboard.SetText(txt ?? "");
                    SetStatus(_ru ? "Журнал скопирован в буфер обмена." : "Activity copied to clipboard.");
                }
                catch { }
            };

            _btnOpenDir = new Button
            {
                Template = Theme.PillButtonTemplate("secondary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(12, 6, 12, 6),
                Content = new TextBlock { FontSize = 11, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextPrimary }
            };
            _btnOpenDir.Click += delegate
            {
                string d = (_txtPath.Text ?? "").Trim();
                if (Directory.Exists(d))
                {
                    try { Process.Start(new ProcessStartInfo("explorer.exe", d) { UseShellExecute = true }); } catch { }
                }
            };

            rightTools.Children.Add(_btnCopyLog);
            rightTools.Children.Add(_btnOpenDir);
            Grid.SetColumn(_btnToggleRaw, 0);
            Grid.SetColumn(rightTools, 2);
            tools.Children.Add(_btnToggleRaw);
            tools.Children.Add(rightTools);
            Grid.SetRow(tools, 1);
            g.Children.Add(tools);
            return g;
        }

        private void UpdateRawToggleLabel()
        {
            if (_btnToggleRaw == null) return;
            TextBlock tb = (TextBlock)_btnToggleRaw.Content;
            if (_ru) tb.Text = _rawLogVisible ? "Понятный журнал" : "Тех. лог";
            else tb.Text = _rawLogVisible ? "Readable Feed" : "Raw Log";
        }

        private UIElement BuildBottomDock()
        {
            StackPanel dock = new StackPanel { Margin = new Thickness(0, 12, 0, 0) };

            _progressTrack = new Border
            {
                Height = 6,
                CornerRadius = new CornerRadius(3),
                Background = Theme.ProgressTrack,
                ClipToBounds = true
            };
            _progressFill = new Border
            {
                Height = 6,
                Width = 0,
                HorizontalAlignment = HorizontalAlignment.Left,
                CornerRadius = new CornerRadius(3),
                Background = Theme.AccentGradient()
            };
            _progressTrack.Child = _progressFill;
            dock.Children.Add(_progressTrack);

            _lblFooterStatus = new TextBlock
            {
                FontSize = 11,
                Foreground = Theme.ShellTextSecondary,
                Margin = new Thickness(0, 7, 0, 10),
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            dock.Children.Add(_lblFooterStatus);

            Grid btnRow = new Grid();
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1.42, GridUnitType.Star) });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1.18, GridUnitType.Star) });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
            btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(0.9, GridUnitType.Star) });

            _btnInstall = new Button
            {
                Template = Theme.PillButtonTemplate("primary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(12, 10, 12, 10),
                Content = new TextBlock { FontSize = 12, FontWeight = FontWeights.Bold, Foreground = Theme.PrimaryOn }
            };
            _btnInstall.Click += delegate { StartInstallAction(); };

            _btnVerify = new Button
            {
                Template = Theme.PillButtonTemplate("secondary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(10, 10, 10, 10),
                Content = new TextBlock { FontSize = 11.5, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextPrimary }
            };
            _btnVerify.Click += delegate { StartVerifyAction(); };

            _btnRestartProxy = new Button
            {
                Template = Theme.PillButtonTemplate("secondary"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(10, 10, 10, 10),
                Content = new TextBlock { FontSize = 11.5, FontWeight = FontWeights.SemiBold, Foreground = Theme.TextPrimary }
            };
            _btnRestartProxy.Click += delegate { StartRestartProxyAction(); };

            _btnUninstall = new Button
            {
                Template = Theme.PillButtonTemplate("danger"),
                Cursor = Cursors.Hand,
                Padding = new Thickness(10, 10, 10, 10),
                Content = new TextBlock { FontSize = 11.5, FontWeight = FontWeights.SemiBold, Foreground = Theme.DangerFg }
            };
            _btnUninstall.Click += delegate { StartUninstallAction(); };

            Grid.SetColumn(_btnInstall, 0);
            Grid.SetColumn(_btnVerify, 2);
            Grid.SetColumn(_btnRestartProxy, 4);
            Grid.SetColumn(_btnUninstall, 6);
            btnRow.Children.Add(_btnInstall);
            btnRow.Children.Add(_btnVerify);
            btnRow.Children.Add(_btnRestartProxy);
            btnRow.Children.Add(_btnUninstall);

            dock.Children.Add(btnRow);
            return dock;
        }

        private Border MakeCard()
        {
            return new Border
            {
                Background = Theme.GlassCardBrush(),
                BorderBrush = Theme.GlassBorderBrush(),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(14),
                Padding = new Thickness(15, 11, 15, 11),
                Margin = new Thickness(0, 0, 0, 10)
            };
        }

        private TextBlock MakeSectionLabel()
        {
            return new TextBlock
            {
                FontSize = 10.5,
                FontWeight = FontWeights.Bold,
                Foreground = Theme.AccentIce
            };
        }

        private TextBox MakeTextBox(string initial)
        {
            return new TextBox
            {
                Text = initial,
                Template = Theme.RoundedTextBoxTemplate(),
                Background = Theme.BgInput,
                Foreground = Theme.InputFg,
                CaretBrush = Theme.InputCaret,
                SelectionBrush = Theme.SelectionBrush,
                BorderBrush = Theme.BorderSoft,
                BorderThickness = new Thickness(1),
                Padding = new Thickness(10, 7, 10, 7),
                FontSize = 11.5,
                VerticalContentAlignment = VerticalAlignment.Center
            };
        }

        private BitmapImage LoadAvatarBitmap()
        {
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(Program.AvatarResource))
                {
                    if (s == null) return null;
                    MemoryStream ms = new MemoryStream();
                    s.CopyTo(ms);
                    ms.Position = 0;
                    BitmapImage bmp = new BitmapImage();
                    bmp.BeginInit();
                    bmp.CacheOption = BitmapCacheOption.OnLoad;
                    bmp.StreamSource = ms;
                    bmp.EndInit();
                    bmp.Freeze();
                    return bmp;
                }
            }
            catch { return null; }
        }

        private void SwitchTab(int index, bool animate)
        {
            _activeTab = index == 1 ? 1 : 0;
            Grid target = _activeTab == 0 ? _ctrlPanel : _logPanel;
            Grid other = _activeTab == 0 ? _logPanel : _ctrlPanel;
            other.Visibility = Visibility.Collapsed;
            target.Visibility = Visibility.Visible;
            StyleTabButton(_tabCtrlBtn, _activeTab == 0);
            StyleTabButton(_tabLogBtn, _activeTab == 1);

            if (animate)
            {
                TranslateTransform tt = target.RenderTransform as TranslateTransform;
                if (tt == null) { tt = new TranslateTransform(0, 0); target.RenderTransform = tt; }
                CubicEase ease = new CubicEase { EasingMode = EasingMode.EaseOut };
                target.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0.0, 1.0, TimeSpan.FromMilliseconds(180)) { EasingFunction = ease });
                tt.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(8.0, 0.0, TimeSpan.FromMilliseconds(180)) { EasingFunction = ease });
            }
            else
            {
                target.Opacity = 1.0;
            }
        }

        private void StyleTabButton(Button btn, bool active)
        {
            TextBlock tb = btn.Content as TextBlock;
            if (tb != null)
            {
                tb.Foreground = active ? Theme.TabActiveFg : Theme.TabInactiveFg;
                tb.FontWeight = active ? FontWeights.Bold : FontWeights.SemiBold;
            }
            btn.Template = Theme.TabButtonTemplate(active);
            btn.Background = Brushes.Transparent;
        }

        private void ApplyLocale()
        {
            if (_ru)
            {
                _lblSubtitle.Text = "Панель управления · Antigravity";
                _lblStatusIdeTitle.Text = "Antigravity";
                _lblStatusNodeTitle.Text = "Node.js";
                _lblStatusProxyTitle.Text = "Прокси";
                _lblStatusAgPatchTitle.Text = "AGPatch";
                _lblAgPatchBtn.Text = "AGPatch · Регион";
                _btnAgPatch.ToolTip = "Применить AGPatch v3.0.0 для Antigravity IDE и CLI (с бэкапом .orig)";
                _btnAgPatchRestore.ToolTip = "Откатить AGPatch (восстановить оригинальные .orig бэкапы)";

                ((TextBlock)_tabCtrlBtn.Content).Text = "Управление";
                ((TextBlock)_tabLogBtn.Content).Text = "Журнал";
                ((TextBlock)_langBtn.Content).Text = "RU | EN";

                _lblPathHeader.Text = "РАБОЧАЯ ПАПКА";
                ((TextBlock)_btnBrowse.Content).Text = "Обзор";

                _lblOptionsHeader.Text = "ПАРАМЕТРЫ";
                SetOptionText(0, "Автозапуск прокси с Windows", "Добавляет тихий ярлык в автозагрузку Windows, чтобы прокси включался сам без окон консоли.");
                SetOptionText(1, "Заморозить автообновления", "Запрещает Antigravity тихо обновляться и перезаписывать применённые патчи.");
                SetOptionText(2, "Кнопка AgArmor рядом с Settings", "Показывает компактный значок статуса AgArmor внизу левой панели.");
                SetOptionText(3, "Тема и скругление", "Четыре темы AgArmor: Светлая (#f7f7f4), Тёмная (#121417), Неон (#0b1020) и Мята (#16191e). Выбор сразу перекрашивает панель, сохраняется в конфиг и обновляет Antigravity; скругление углов окна на Windows 10/11.");
                _lblThemeLight.Text = "Светлая";
                _lblThemeDark.Text = "Тёмная";
                if (_lblThemeNeon != null) _lblThemeNeon.Text = "Неон";
                if (_lblThemeMint != null) _lblThemeMint.Text = "Мята";
                SetOptionText(4, "Шрифт Comfortaa в Antigravity", "Применяет шрифт Comfortaa к интерфейсу и чату Antigravity, оставляя блоки кода моноширинными.");
                SetOptionText(5, "Безопасный аналог Steps (опционально)", "По умолчанию выключено — используются родные встроенные Steps Antigravity (update_steps). Включите только если хотите заменить их локальным виджетом AgArmor.");
                SetOptionText(6, "Безопасный режим Proxy-Only", "Не изменяет language_server.exe — работают только правила, хуки, маршрутизация и прокси.");
                SetOptionText(7, "Запустить и проверить после установки", "Автоматически откроет Antigravity и подтвердит, что прокси и слои активны.");

                _lblNetHeader.Text = "СЕТЬ И ПРОКСИ";
                _lblPort.Text = "Локальный порт";
                _lblUpstream.Text = "Внешний прокси (пусто = авто)";

                _feedEmptyHint.Text = "Здесь появится понятный ход действий — нажмите «Установить», «Проверить» или «Рестарт прокси».";
                ((TextBlock)_btnCopyLog.Content).Text = "Копировать";
                ((TextBlock)_btnOpenDir.Content).Text = "Папка";

                ((TextBlock)_btnInstall.Content).Text = "Установить";
                ((TextBlock)_btnVerify.Content).Text = "Проверить";
                ((TextBlock)_btnRestartProxy.Content).Text = "Рестарт прокси";
                ((TextBlock)_btnUninstall.Content).Text = "Удалить";

                if (!_busy) _lblFooterStatus.Text = "Готово · " + (_txtPath.Text ?? "");
            }
            else
            {
                _lblSubtitle.Text = "Control Center · Antigravity";
                _lblStatusIdeTitle.Text = "Antigravity";
                _lblStatusNodeTitle.Text = "Node.js";
                _lblStatusProxyTitle.Text = "Proxy";
                _lblStatusAgPatchTitle.Text = "AGPatch";
                _lblAgPatchBtn.Text = "AGPatch · Region";
                _btnAgPatch.ToolTip = "Apply AGPatch v3.0.0 to Antigravity Desktop IDE & CLI (with .orig backups)";
                _btnAgPatchRestore.ToolTip = "Restore AGPatch (.orig stock backups)";

                ((TextBlock)_tabCtrlBtn.Content).Text = "Controls";
                ((TextBlock)_tabLogBtn.Content).Text = "Activity";
                ((TextBlock)_langBtn.Content).Text = "EN | RU";

                _lblPathHeader.Text = "WORKSPACE DIRECTORY";
                ((TextBlock)_btnBrowse.Content).Text = "Browse";

                _lblOptionsHeader.Text = "OPTIONS";
                SetOptionText(0, "Autostart proxy with Windows", "Adds a silent Startup shortcut so the local proxy starts automatically without console windows.");
                SetOptionText(1, "Freeze auto-updates", "Locks app-update.yml so background updates do not wipe applied patches.");
                SetOptionText(2, "AgArmor pill next to Settings", "Shows a compact status pill docked next to Settings in the bottom sidebar.");
                SetOptionText(3, "Theme & corners", "Four AgArmor themes: Light (#f7f7f4), Dark (#121417), Neon (#0b1020), and Mint (#16191e). Selecting one recolours the control center, updates config, and pushes the skin live to Antigravity; rounded window corners on Windows 10/11.");
                _lblThemeLight.Text = "Light";
                _lblThemeDark.Text = "Dark";
                if (_lblThemeNeon != null) _lblThemeNeon.Text = "Neon";
                if (_lblThemeMint != null) _lblThemeMint.Text = "Mint";
                SetOptionText(4, "Comfortaa font in Antigravity", "Applies Comfortaa to Antigravity UI and chat while keeping code blocks monospace.");
                SetOptionText(5, "Safe Steps analogue (optional)", "Off by default — Antigravity's native built-in Steps (update_steps) run untouched. Turn on only if you prefer AgArmor's local floating steps card.");
                SetOptionText(6, "Proxy-Only Safe Mode", "Leaves language_server.exe untouched; keeps rules, hooks, ASAR routing, and proxy.");
                SetOptionText(7, "Launch & verify after install", "Starts Antigravity automatically and checks that all layers and proxy routing respond.");

                _lblNetHeader.Text = "NETWORK & PROXY";
                _lblPort.Text = "Local Port";
                _lblUpstream.Text = "Upstream Proxy (blank = auto)";

                _feedEmptyHint.Text = "Step-by-step progress appears here — click Install, Verify, or Restart Proxy.";
                ((TextBlock)_btnCopyLog.Content).Text = "Copy";
                ((TextBlock)_btnOpenDir.Content).Text = "Folder";

                ((TextBlock)_btnInstall.Content).Text = "Install / Update";
                ((TextBlock)_btnVerify.Content).Text = "Verify";
                ((TextBlock)_btnRestartProxy.Content).Text = "Restart Proxy";
                ((TextBlock)_btnUninstall.Content).Text = "Uninstall";

                if (!_busy) _lblFooterStatus.Text = "Ready · " + (_txtPath.Text ?? "");
            }
            UpdateNetSummary();
            UpdateRawToggleLabel();
        }

        private void SetOptionText(int i, string title, string desc)
        {
            _optTitles[i].Text = title;
            _optDescs[i].Text = desc;
        }

        private void OnDragMove(object sender, MouseButtonEventArgs e)
        {
            if (e.ChangedButton == MouseButton.Left) { try { DragMove(); } catch { } }
        }

        private void OnBrowseFolder(object sender, RoutedEventArgs e)
        {
            using (System.Windows.Forms.FolderBrowserDialog dlg = new System.Windows.Forms.FolderBrowserDialog())
            {
                dlg.SelectedPath = Directory.Exists(_txtPath.Text) ? _txtPath.Text : @"C:\Tools";
                dlg.Description = _ru ? "Выберите папку AgArmor" : "Choose AgArmor folder";
                if (dlg.ShowDialog() == System.Windows.Forms.DialogResult.OK)
                {
                    _txtPath.Text = dlg.SelectedPath;
                    ApplyLocale();
                }
            }
        }

        private SolidColorBrush StatusBrushFor(string kind)
        {
            if (kind == "ok") return Theme.StatusOk;
            if (kind == "warn") return Theme.StatusWarn;
            if (kind == "err") return Theme.StatusErr;
            return Theme.StatusIdle;
        }

        private void SetChip(Ellipse dot, TextBlock label, SolidColorBrush brush, string text)
        {
            if (dot != null) dot.Fill = brush;
            if (label != null) label.Text = text;
        }

        private void SetChipState(int idx, string kind, string text)
        {
            ChipState st = new ChipState(kind, text);
            if (idx == 0) { _chipIdeState = st; SetChip(_dotIde, _lblStatusIdeVal, StatusBrushFor(kind), text); }
            else if (idx == 1) { _chipNodeState = st; SetChip(_dotNode, _lblStatusNodeVal, StatusBrushFor(kind), text); }
            else if (idx == 2) { _chipProxyState = st; SetChip(_dotProxy, _lblStatusProxyVal, StatusBrushFor(kind), text); }
            else if (idx == 3) { _chipAgPatchState = st; SetChip(_dotAgPatch, _lblStatusAgPatchVal, StatusBrushFor(kind), text); }
        }

        private void RestoreSidebarChips()
        {
            SetChip(_dotIde, _lblStatusIdeVal, StatusBrushFor(_chipIdeState.Kind), _chipIdeState.Text);
            SetChip(_dotNode, _lblStatusNodeVal, StatusBrushFor(_chipNodeState.Kind), _chipNodeState.Text);
            SetChip(_dotProxy, _lblStatusProxyVal, StatusBrushFor(_chipProxyState.Kind), _chipProxyState.Text);
            SetChip(_dotAgPatch, _lblStatusAgPatchVal, StatusBrushFor(_chipAgPatchState.Kind), _chipAgPatchState.Text);
        }

        private void RefreshEnvironmentAsync()
        {
            int port = ParsePort();
            string installDir = (_txtPath != null ? (_txtPath.Text ?? "") : "").Trim();
            ThreadPool.QueueUserWorkItem(delegate
            {
                string host = CoreEngine.FindAntigravityRoot();
                string ver = CoreEngine.ReadAsarVersion(host);
                string node = CoreEngine.GetNodeVersion();
                bool proxy = CoreEngine.IsPortOpen(port);
                AgPatchRunSummary ag = CoreEngine.QueryAgPatchStatus(installDir);

                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (!string.IsNullOrEmpty(host))
                        SetChipState(0, "ok", !string.IsNullOrEmpty(ver) ? ("v" + ver) : (_ru ? "Найдена" : "Found"));
                    else
                        SetChipState(0, "warn", _ru ? "Не найдена" : "Not found");

                    if (!string.IsNullOrEmpty(node))
                        SetChipState(1, "ok", node);
                    else
                        SetChipState(1, "warn", _ru ? "Установится" : "Auto-install");

                    if (proxy)
                        SetChipState(2, "ok", ":" + port + (_ru ? " Активен" : " Live"));
                    else
                        SetChipState(2, "idle", _ru ? "Выкл" : "Off");

                    UpdateAgPatchChip(ag);
                }));
            });
        }

        private void UpdateAgPatchChip(AgPatchRunSummary ag)
        {
            if (ag == null || !ag.Parsed || ag.Targets.Count == 0)
            {
                SetChipState(3, "idle", _ru ? "Готов" : "Ready");
                return;
            }
            int found = 0;
            int allPatched = 0;
            List<string> parts = new List<string>();
            for (int i = 0; i < ag.Targets.Count; i++)
            {
                AgPatchTargetInfo ti = ag.Targets[i];
                if (!ti.Exists) continue;
                found++;
                int total = ti.PatchedCount + ti.StockCount;
                string tag = (ti.Kind == "cli") ? "CLI" : "IDE";
                if (ti.Status == "patched") allPatched++;
                parts.Add(tag + " " + ti.PatchedCount + "/" + total);
            }
            if (found == 0)
            {
                SetChipState(3, "idle", _ru ? "Нет целей" : "No targets");
                return;
            }
            string summary = string.Join(" · ", parts.ToArray());
            SetChipState(3, (allPatched == found) ? "ok" : "warn", summary);
        }

        private int ParsePort()
        {
            int p;
            if (_txtPort != null && int.TryParse((_txtPort.Text ?? "").Trim(), out p) && p >= 1024 && p <= 65535) return p;
            return 50100;
        }

        private AppOptions ReadOptions()
        {
            AppOptions o = new AppOptions();
            o.InstallDir = (_txtPath.Text ?? @"C:\Tools\AgArmor").Trim();
            if (string.IsNullOrEmpty(o.InstallDir)) o.InstallDir = @"C:\Tools\AgArmor";
            o.AutostartProxy = _chkAutostart.IsChecked == true;
            o.FreezeUpdates = _chkFreeze.IsChecked == true;
            o.ShowBadge = _chkBadge.IsChecked == true;
            o.DarkTheme = _chkDarkTheme.IsChecked == true;
            o.ThemeBg = _themeBg;
            o.ComfortaaFont = _chkComfortaaFont.IsChecked == true;
            o.SafeStepsAnalogue = _chkSafeSteps.IsChecked == true;
            o.ProxyOnly = _chkProxyOnly.IsChecked == true;
            o.LaunchAndVerify = _chkLaunch.IsChecked == true;
            o.ProxyPort = ParsePort();
            o.UpstreamProxy = (_txtUpstream.Text ?? "").Trim();
            return o;
        }

        private void SetBusy(bool busy)
        {
            _busy = busy;
            _btnInstall.IsEnabled = !busy;
            _btnVerify.IsEnabled = !busy;
            _btnRestartProxy.IsEnabled = !busy;
            _btnUninstall.IsEnabled = !busy;
            if (_btnAgPatch != null) _btnAgPatch.IsEnabled = !busy;
            if (_btnAgPatchRestore != null) _btnAgPatchRestore.IsEnabled = !busy;
            _btnBrowse.IsEnabled = !busy;
            _txtPath.IsEnabled = !busy;
            _txtPort.IsEnabled = !busy;
            _txtUpstream.IsEnabled = !busy;
        }

        private void SetStatus(string text)
        {
            _lastFooterStatus = text;
            Dispatcher.BeginInvoke(new Action(delegate { if (_lblFooterStatus != null) _lblFooterStatus.Text = text; }));
        }

        private void SetProgress(double ratio, string statusText)
        {
            _progressRatio = Math.Max(0.0, Math.Min(1.0, ratio));
            if (statusText != null) _lastFooterStatus = statusText;
            Dispatcher.BeginInvoke(new Action(delegate
            {
                if (_progressTrack == null || _progressFill == null) return;
                double maxW = _progressTrack.ActualWidth > 0 ? _progressTrack.ActualWidth : 540.0;
                double targetW = maxW * _progressRatio;
                if (_previewMode)
                {
                    _progressFill.Width = targetW;
                }
                else
                {
                    DoubleAnimation anim = new DoubleAnimation(targetW, TimeSpan.FromMilliseconds(260));
                    anim.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
                    _progressFill.BeginAnimation(FrameworkElement.WidthProperty, anim);
                }
                if (statusText != null && _lblFooterStatus != null) _lblFooterStatus.Text = statusText;
            }));
        }

        private void ClearJournal()
        {
            lock (_rawLogBuffer) { _rawLogBuffer.Length = 0; }
            lock (_humanLogBuffer) { _humanLogBuffer.Length = 0; }
            lock (_journalRecords) { _journalRecords.Clear(); }
            Action act = delegate
            {
                if (_feedStack != null) _feedStack.Children.Clear();
                if (_feedEmptyHint != null) _feedEmptyHint.Visibility = Visibility.Visible;
                if (_rawLogBox != null) _rawLogBox.Clear();
            };
            if (Dispatcher.CheckAccess()) act(); else Dispatcher.BeginInvoke(act);
        }

        private void RebuildJournalVisuals()
        {
            if (_feedStack == null) return;
            _feedStack.Children.Clear();
            List<JournalRecord> snap;
            lock (_journalRecords) { snap = new List<JournalRecord>(_journalRecords); }
            if (snap.Count == 0)
            {
                if (_feedEmptyHint != null) _feedEmptyHint.Visibility = Visibility.Visible;
                return;
            }
            if (_feedEmptyHint != null) _feedEmptyHint.Visibility = Visibility.Collapsed;
            for (int i = 0; i < snap.Count; i++)
            {
                RenderJournalRecord(snap[i], false);
            }
        }

        private void RenderJournalRecord(JournalRecord rec, bool animate)
        {
            if (_feedStack == null || rec == null) return;
            if (_feedEmptyHint != null) _feedEmptyHint.Visibility = Visibility.Collapsed;

            SolidColorBrush accent = Theme.AccentIce;
            SolidColorBrush badgeBg = Theme.BadgeBg;
            string iconData = "M 0,4.5 L 9,4.5 M 5.5,1 L 9,4.5 L 5.5,8";
            if (rec.Kind == "ok")
            {
                accent = Theme.StatusOk;
                badgeBg = Theme.BadgeOkBg;
                iconData = "M 0,4.5 L 3.2,7.8 L 9.5,1";
            }
            else if (rec.Kind == "warn")
            {
                accent = Theme.StatusWarn;
                badgeBg = Theme.BadgeWarnBg;
                iconData = "M 4.5,0.5 L 4.5,5.5 M 4.5,8 L 4.5,8.2";
            }
            else if (rec.Kind == "err")
            {
                accent = Theme.StatusErr;
                badgeBg = Theme.BadgeErrBg;
                iconData = "M 1,1 L 8,8 M 8,1 L 1,8";
            }

            Border item = new Border
            {
                Background = Theme.InputDeep,
                BorderBrush = Theme.BadgeBg2Border,
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(11),
                Padding = new Thickness(11, 8, 11, 8),
                Margin = new Thickness(0, 0, 0, 7),
                RenderTransform = new TranslateTransform(0, 0)
            };

            Grid row = new Grid();
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            Border badge = new Border
            {
                Width = 24,
                Height = 24,
                CornerRadius = new CornerRadius(12),
                Background = badgeBg,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 10, 0),
                Child = Theme.VectorIcon(iconData, 10, accent, 1.9)
            };

            StackPanel textCol = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            textCol.Children.Add(new TextBlock
            {
                Text = rec.Title,
                FontSize = 12,
                FontWeight = FontWeights.SemiBold,
                Foreground = Theme.InputFg
            });
            if (!string.IsNullOrEmpty(rec.Detail))
            {
                textCol.Children.Add(new TextBlock
                {
                    Text = rec.Detail,
                    FontSize = 10.5,
                    Foreground = Theme.InputMutedFg,
                    TextWrapping = TextWrapping.Wrap,
                    Margin = new Thickness(0, 2, 0, 0)
                });
            }

            TextBlock timeLbl = new TextBlock
            {
                Text = rec.Time,
                FontSize = 10,
                Foreground = Theme.InputTimeFg,
                VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(10, 2, 0, 0)
            };

            Grid.SetColumn(badge, 0);
            Grid.SetColumn(textCol, 1);
            Grid.SetColumn(timeLbl, 2);
            row.Children.Add(badge);
            row.Children.Add(textCol);
            row.Children.Add(timeLbl);
            item.Child = row;
            _feedStack.Children.Add(item);
            if (_feedScroll != null) _feedScroll.ScrollToEnd();

            if (animate && !_previewMode)
            {
                CubicEase ease = new CubicEase { EasingMode = EasingMode.EaseOut };
                item.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(180)) { EasingFunction = ease });
                ((TranslateTransform)item.RenderTransform).BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(6, 0, TimeSpan.FromMilliseconds(180)) { EasingFunction = ease });
            }
        }

        private void AppendRaw(string line)
        {
            if (line == null) return;
            lock (_rawLogBuffer) { _rawLogBuffer.AppendLine(line); }
            Dispatcher.BeginInvoke(new Action(delegate
            {
                if (_rawLogBox == null) return;
                _rawLogBox.AppendText(line + Environment.NewLine);
                _rawLogBox.ScrollToEnd();
            }));
        }

        private void AddJournalEntry(string kind, string title, string detail, bool animate)
        {
            string ts = DateTime.Now.ToString("HH:mm:ss");
            lock (_humanLogBuffer) { _humanLogBuffer.AppendLine("[" + ts + "] " + title + (string.IsNullOrEmpty(detail) ? "" : " — " + detail)); }
            JournalRecord rec = new JournalRecord { Kind = kind, Title = title, Detail = detail, Time = ts };
            lock (_journalRecords) { _journalRecords.Add(rec); }

            Action act = delegate { RenderJournalRecord(rec, animate); };
            if (Dispatcher.CheckAccess()) act(); else Dispatcher.BeginInvoke(act);
        }

        private void StartInstallAction()
        {
            if (_busy) return;
            AppOptions opts = ReadOptions();
            SetBusy(true);
            SwitchTab(1, true);
            ClearJournal();
            SetProgress(0.08, _ru ? "Подготовка..." : "Preparing...");
            AddJournalEntry("info", _ru ? "Старт установки AgArmor" : "Starting AgArmor setup", opts.InstallDir, true);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    // 1. Node.js
                    SetProgress(0.16, _ru ? "Проверка Node.js..." : "Checking Node.js...");
                    string nodeVer = CoreEngine.GetNodeVersion();
                    if (string.IsNullOrEmpty(nodeVer))
                    {
                        AddJournalEntry("info", _ru ? "Установка Node.js LTS" : "Installing Node.js LTS", _ru ? "Загрузка через winget..." : "Downloading via winget...", true);
                        string o, e;
                        int wrc = CoreEngine.RunProcess("winget",
                            "install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements",
                            null, out o, out e, AppendRaw);
                        if (wrc != 0) throw new Exception(_ru ? "Нужен Node.js 20+. Установите с nodejs.org и повторите." : "Node.js 20+ is required. Install from nodejs.org and retry.");
                        string machinePath = Environment.GetEnvironmentVariable("Path", EnvironmentVariableTarget.Machine) ?? "";
                        string userPath = Environment.GetEnvironmentVariable("Path", EnvironmentVariableTarget.User) ?? "";
                        Environment.SetEnvironmentVariable("Path", machinePath + ";" + userPath);
                        nodeVer = CoreEngine.GetNodeVersion();
                    }
                    AddJournalEntry("ok", _ru ? "Node.js готов" : "Node.js ready", (_ru ? "Версия " : "Version ") + (nodeVer ?? "LTS"), true);

                    // 2. Extract files & write config
                    SetProgress(0.30, _ru ? "Распаковка файлов..." : "Extracting files...");
                    CoreEngine.ExtractPayload(opts.InstallDir, AppendRaw);
                    CoreEngine.ApplyConfig(opts.InstallDir, opts);
                    AddJournalEntry("ok", _ru ? "Файлы и настройки сохранены" : "Files & settings saved",
                        (_ru ? "Порт прокси: " : "Proxy port: ") + opts.ProxyPort + (opts.ProxyOnly ? " (Proxy-Only)" : ""), true);

                    string cli = "\"" + System.IO.Path.Combine(opts.InstallDir, "bin", "agarmor.mjs") + "\"";

                    // 3. Detect Antigravity & profile
                    SetProgress(0.45, _ru ? "Поиск Antigravity..." : "Checking Antigravity...");
                    string probeOut, probeErr;
                    int prc = CoreEngine.RunProcess("node", cli + " host probe --json", opts.InstallDir, out probeOut, out probeErr, null);
                    AppendRaw(probeOut);
                    if (prc != 0 || string.IsNullOrWhiteSpace(probeOut))
                        throw new Exception(_ru ? "Antigravity не найдена. Запустите её хотя бы один раз перед установкой." : "Antigravity not detected. Launch it once before installing.");
                    Match vm = Regex.Match(probeOut, "\"hostVersion\"\\s*:\\s*\"([^\"]+)\"");
                    string hv = vm.Success ? ("v" + vm.Groups[1].Value) : "";
                    if (probeOut.Contains("\"synthesized\": true") || probeOut.Contains("\"synthesized\":true"))
                    {
                        AddJournalEntry("info", _ru ? "Адаптация под новую версию" : "Adapting to new release", hv, true);
                        string ao, ae;
                        CoreEngine.RunProcess("node", cli + " autoprofile --apply", opts.InstallDir, out ao, out ae, AppendRaw);
                    }
                    AddJournalEntry("ok", _ru ? "Antigravity найдена" : "Antigravity detected",
                        !string.IsNullOrEmpty(hv) ? ((_ru ? "Версия " : "Version ") + hv + (_ru ? ", профиль совместим" : ", profile ready")) : (_ru ? "Профиль совместим" : "Profile ready"), true);

                    // 4. Close IDE & install layers
                    SetProgress(0.62, _ru ? "Применение патчей и темы..." : "Applying layers & theme...");
                    CoreEngine.StopAntigravityProcesses(AppendRaw);

                    string layersArg = opts.FreezeUpdates
                        ? ""
                        : (opts.ProxyOnly ? " --layer=baseline,rules,hooks,ide" : " --layer=baseline,rules,hooks,ide,binary,cli");
                    string proxyOnlyArg = opts.ProxyOnly ? " --proxy-only" : "";
                    string io, ie;
                    int irc = CoreEngine.RunProcess("node", cli + " install --apply --force" + proxyOnlyArg + layersArg,
                        opts.InstallDir, out io, out ie, AppendRaw);
                    if (irc != 0)
                    {
                        string detail = "";
                        string merged = (ie ?? "") + "\n" + (io ?? "");
                        string[] lines = merged.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                        for (int li = lines.Length - 1; li >= 0; li--)
                        {
                            string ln = lines[li].Trim();
                            if (ln.Contains("ERROR") || ln.Contains("blocked") || ln.Contains("locked") || ln.Contains("no-original"))
                            {
                                detail = " [" + (ln.Length > 90 ? ln.Substring(0, 90) + "..." : ln) + "]";
                                break;
                            }
                        }
                        throw new Exception((_ru ? "Не удалось применить слои" : "Layer installation failed") + detail + (_ru ? " (подробности в «Тех. лог»)." : " (inspect Raw Log)."));
                    }

                    // 4b. v2.4.3: apply AGPatch IDE/CLI sites automatically so the status panel
                    // (AGPatch 3/3 · CLI 4/4) matches a completed standard installation.
                    // A missing CLI or a non-fatal AGPatch warning must not abort the setup.
                    try
                    {
                        string apExe = CoreEngine.EnsureAgPatchExe(opts.InstallDir);
                        string apo, ape;
                        int aprc = CoreEngine.RunProcess(apExe, "--all --json", System.IO.Path.GetDirectoryName(apExe), out apo, out ape, AppendRaw);
                        AgPatchRunSummary aps = CoreEngine.ParseAgPatchJson(apo);
                        if (aprc == 0 && aps.Parsed && aps.Targets.Count > 0)
                        {
                            int patchedSites = 0;
                            int totalSites = 0;
                            for (int ai = 0; ai < aps.Targets.Count; ai++)
                            {
                                AgPatchTargetInfo at = aps.Targets[ai];
                                if (!at.Exists) continue;
                                patchedSites += at.PatchedCount;
                                totalSites += at.PatchedCount + at.StockCount;
                            }
                            AddJournalEntry("ok", _ru ? "AGPatch IDE/CLI" : "AGPatch IDE/CLI",
                                (_ru ? "Пропатчено " : "Patched ") + patchedSites + "/" + totalSites + " (" + (_ru ? "бэкапы .orig сохранены" : ".orig backups kept") + ")", true);
                        }
                        else
                        {
                            AddJournalEntry("warn", _ru ? "AGPatch IDE/CLI" : "AGPatch IDE/CLI",
                                _ru ? "Не применён (код " + aprc + "), подробности в «Тех. лог»." : "Not applied (exit " + aprc + "), see Raw Log.", true);
                        }
                    }
                    catch (Exception apx)
                    {
                        AppendRaw("[WARN] AGPatch: " + apx.Message);
                        AddJournalEntry("warn", _ru ? "AGPatch IDE/CLI" : "AGPatch IDE/CLI", apx.Message, true);
                    }

                    int actualPort = CoreEngine.ReadProxyPort(opts.InstallDir, opts.ProxyPort);
                    if (actualPort != opts.ProxyPort)
                    {
                        int prevPort = opts.ProxyPort;
                        opts.ProxyPort = actualPort;
                        Dispatcher.BeginInvoke(new Action(delegate { if (_txtPort != null) _txtPort.Text = actualPort.ToString(); }));
                        AddJournalEntry("warn", _ru ? "Порт прокси смещён" : "Proxy port shifted",
                            (_ru ? "Занятый порт " : "Busy port ") + prevPort + " -> " + actualPort, true);
                    }

                    if (!opts.FreezeUpdates)
                    {
                        string uo, ue;
                        CoreEngine.RunProcess("node", cli + " update unfreeze --apply", opts.InstallDir, out uo, out ue, AppendRaw);
                    }
                    string themeDesc;
                    if (!opts.DarkTheme)
                    {
                        themeDesc = _ru ? "Патчи и хуки применены, бэкапы сохранены" : "Patches & hooks active with backups";
                    }
                    else
                    {
                        string tk = Theme.KindOf(opts.ThemeBg);
                        if (tk == "neon") themeDesc = _ru ? "Патчи, хуки и тема «Неон» (#0b1020) применены" : "Patches, hooks & Neon theme (#0b1020) active";
                        else if (tk == "dark") themeDesc = _ru ? "Патчи, хуки и тема «Тёмная» (#121417) применены" : "Patches, hooks & Dark Graphite theme (#121417) active";
                        else if (tk == "mint") themeDesc = _ru ? "Патчи, хуки и тема «Мята» (#16191e) применены" : "Patches, hooks & Matte Mint theme (#16191e) active";
                        else themeDesc = _ru ? "Патчи, хуки и светлая тема Ink-on-Paper (#f7f7f4) применены" : "Patches, hooks & Ink-on-Paper light theme (#f7f7f4) active";
                    }
                    AddJournalEntry("ok", _ru ? "Слои и оформление установлены" : "Layers & theme applied", themeDesc, true);

                    // 5. Proxy & autostart
                    SetProgress(0.80, _ru ? "Запуск локального прокси..." : "Starting local proxy...");
                    string do1, de1;
                    int drc = CoreEngine.RunProcess("node", cli + " divert restart", opts.InstallDir, out do1, out de1, AppendRaw);
                    if (drc != 0)
                    {
                        string ro, re;
                        CoreEngine.RunProcess("node", cli + " rollback --layer=ide --apply", opts.InstallDir, out ro, out re, AppendRaw);
                        throw new Exception(_ru ? "Прокси не запустился на порту " + opts.ProxyPort + " (изменения IDE откачены)." : "Proxy failed on port " + opts.ProxyPort + " (IDE rolled back).");
                    }
                    CoreEngine.ConfigureStartupShortcut(opts.InstallDir, opts.AutostartProxy, AppendRaw);
                    AddJournalEntry("ok", _ru ? "Локальный прокси запущен" : "Local proxy running",
                        (_ru ? "Порт " : "Port ") + opts.ProxyPort + (opts.AutostartProxy ? (_ru ? ", автозапуск включён" : ", autostart enabled") : ""), true);

                    // 6. Launch & verify
                    if (opts.LaunchAndVerify)
                    {
                        SetProgress(0.92, _ru ? "Запуск Antigravity и проверка..." : "Launching & verifying...");
                        string lo, le;
                        CoreEngine.RunProcess("node", cli + " app start --cdp=9222", opts.InstallDir, out lo, out le, AppendRaw);
                        Thread.Sleep(4500);
                        string vo, ve;
                        int vr = CoreEngine.RunProcess("node", cli + " verify" + (opts.ProxyOnly ? " --layer=ide" : ""), opts.InstallDir, out vo, out ve, AppendRaw);
                        AddJournalEntry(vr == 0 ? "ok" : "warn",
                            vr == 0 ? (_ru ? "Проверка пройдена" : "Verification passed") : (_ru ? "Проверка с замечаниями" : "Verified with warnings"),
                            vr == 0 ? (_ru ? "Antigravity запущена, прокси и слои в порядке" : "Antigravity launched, proxy & layers aligned") : (_ru ? "Откройте «Тех. лог» для деталей" : "Inspect Raw Log for details"), true);
                    }

                    SetProgress(1.0, _ru ? "Готово! Откройте новый чат (+) в Antigravity." : "All set! Open a new conversation (+) in Antigravity.");
                    AddJournalEntry("ok", _ru ? "Установка завершена" : "Setup complete", _ru ? "Откройте новый чат (+) в Antigravity" : "Open a new conversation (+) in Antigravity", true);
                }
                catch (Exception ex)
                {
                    AppendRaw("[ERROR] " + ex.Message);
                    AddJournalEntry("err", _ru ? "Ошибка установки" : "Setup failed", ex.Message, true);
                    SetProgress(0.0, (_ru ? "Ошибка: " : "Failed: ") + ex.Message);
                }
                finally
                {
                    Dispatcher.BeginInvoke(new Action(delegate { SetBusy(false); RefreshEnvironmentAsync(); }));
                }
            });
        }

        private void StartVerifyAction()
        {
            if (_busy) return;
            AppOptions opts = ReadOptions();
            string cliFile = System.IO.Path.Combine(opts.InstallDir, "bin", "agarmor.mjs");
            if (!File.Exists(cliFile))
            {
                SetStatus(_ru ? "Сначала установите AgArmor в выбранную папку." : "Install AgArmor into the selected folder first.");
                return;
            }
            SetBusy(true);
            SwitchTab(1, true);
            ClearJournal();
            SetProgress(0.25, _ru ? "Проверка состояния..." : "Checking status...");
            AddJournalEntry("info", _ru ? "Запущена диагностика" : "Running diagnostics", opts.InstallDir, true);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    string cli = "\"" + cliFile + "\"";
                    string o, e;
                    int r0 = CoreEngine.RunProcess("node", cli + " doctor", opts.InstallDir, out o, out e, AppendRaw);
                    AddJournalEntry(r0 == 0 ? "ok" : "warn",
                        _ru ? "Среда и файлы" : "Environment check",
                        r0 == 0 ? (_ru ? "Antigravity, Node.js и хуки в порядке" : "Antigravity, Node.js, and hooks OK") : (_ru ? "Есть замечания — см. «Тех. лог»" : "Warnings found — inspect Raw Log"), true);

                    SetProgress(0.60, _ru ? "Проверка патчей IDE..." : "Checking IDE patches...");
                    int r1 = CoreEngine.RunProcess("node", cli + " verify", opts.InstallDir, out o, out e, AppendRaw);
                    AddJournalEntry(r1 == 0 ? "ok" : "warn",
                        _ru ? "Слои совместимости" : "Compatibility layers",
                        r1 == 0 ? (_ru ? "Патчи и резервные копии проверены" : "Patches and backups verified clean") : (_ru ? "Требуется повторная установка или перезапуск IDE" : "Re-install or IDE restart recommended"), true);

                    SetProgress(0.88, _ru ? "Проверка прокси..." : "Checking proxy...");
                    int r2 = CoreEngine.RunProcess("node", cli + " divert status", opts.InstallDir, out o, out e, AppendRaw);
                    bool proxyUp = (r2 == 0) || CoreEngine.IsPortOpen(opts.ProxyPort);
                    AddJournalEntry(proxyUp ? "ok" : "err",
                        _ru ? "Локальный прокси" : "Local proxy",
                        proxyUp ? ((_ru ? "Активен на 127.0.0.1:" : "Listening on 127.0.0.1:") + opts.ProxyPort) : (_ru ? "Прокси не отвечает — нажмите «Рестарт прокси»" : "Proxy not running — click Restart Proxy"), true);

                    bool ok = (r0 == 0 && r1 == 0 && proxyUp);
                    SetProgress(1.0, ok
                        ? (_ru ? "Проверка пройдена: всё работает штатно." : "Verification passed: everything is healthy.")
                        : (_ru ? "Проверка завершена с предупреждениями." : "Verification completed with warnings."));
                }
                catch (Exception ex)
                {
                    AppendRaw("[ERROR] " + ex.Message);
                    AddJournalEntry("err", _ru ? "Ошибка проверки" : "Verify error", ex.Message, true);
                    SetProgress(0.0, ex.Message);
                }
                finally
                {
                    Dispatcher.BeginInvoke(new Action(delegate { SetBusy(false); RefreshEnvironmentAsync(); }));
                }
            });
        }

        private void StartRestartProxyAction()
        {
            if (_busy) return;
            AppOptions opts = ReadOptions();
            string cliFile = System.IO.Path.Combine(opts.InstallDir, "bin", "agarmor.mjs");
            if (!File.Exists(cliFile))
            {
                SetStatus(_ru ? "Папка AgArmor не найдена." : "AgArmor directory not found.");
                return;
            }
            SetBusy(true);
            SwitchTab(1, true);
            ClearJournal();
            SetProgress(0.45, _ru ? "Перезапуск прокси..." : "Restarting proxy...");
            AddJournalEntry("info", _ru ? "Перезапуск прокси" : "Restarting local proxy", (_ru ? "Порт " : "Port ") + opts.ProxyPort, true);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    CoreEngine.ApplyConfig(opts.InstallDir, opts);
                    string o, e;
                    int rc = CoreEngine.RunProcess("node", "\"" + cliFile + "\" divert restart", opts.InstallDir, out o, out e, AppendRaw);
                    if (rc == 0)
                    {
                        AddJournalEntry("ok", _ru ? "Прокси перезапущен" : "Proxy restarted", (_ru ? "Слушает 127.0.0.1:" : "Listening on 127.0.0.1:") + opts.ProxyPort, true);
                        SetProgress(1.0, _ru ? "Прокси перезапущен на порту " + opts.ProxyPort : "Proxy restarted on port " + opts.ProxyPort);
                    }
                    else
                    {
                        AddJournalEntry("err", _ru ? "Не удалось запустить прокси" : "Proxy restart failed", _ru ? "Подробности в «Тех. лог»" : "Inspect Raw Log for details", true);
                        SetProgress(0.0, _ru ? "Ошибка перезапуска прокси." : "Failed to restart proxy.");
                    }
                }
                catch (Exception ex)
                {
                    AppendRaw("[ERROR] " + ex.Message);
                    AddJournalEntry("err", _ru ? "Ошибка" : "Error", ex.Message, true);
                    SetProgress(0.0, ex.Message);
                }
                finally
                {
                    Dispatcher.BeginInvoke(new Action(delegate { SetBusy(false); RefreshEnvironmentAsync(); }));
                }
            });
        }

        private void StartUninstallAction()
        {
            if (_busy) return;
            MessageBoxResult ans = MessageBox.Show(
                _ru ? "Откатить все изменения AgArmor, остановить прокси, убрать автозапуск и вернуть оригинальные файлы Antigravity?"
                    : "Rollback all AgArmor changes, stop the local proxy, remove autostart, and restore original Antigravity files?",
                "AgArmor", MessageBoxButton.YesNo, MessageBoxImage.Question);
            if (ans != MessageBoxResult.Yes) return;

            AppOptions opts = ReadOptions();
            string cliFile = System.IO.Path.Combine(opts.InstallDir, "bin", "agarmor.mjs");
            if (!File.Exists(cliFile))
            {
                SetStatus(_ru ? "Папка AgArmor не найдена." : "AgArmor directory not found.");
                return;
            }
            SetBusy(true);
            SwitchTab(1, true);
            ClearJournal();
            SetProgress(0.30, _ru ? "Удаление и восстановление..." : "Uninstalling & restoring...");
            AddJournalEntry("info", _ru ? "Запущен откат AgArmor" : "Starting AgArmor rollback", _ru ? "Закрытие процессов и восстановление оригиналов..." : "Closing processes and restoring backups...", true);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    CoreEngine.StopAntigravityProcesses(AppendRaw);
                    string o, e;
                    int rc = CoreEngine.RunProcess("node", "\"" + cliFile + "\" uninstall --apply", opts.InstallDir, out o, out e, AppendRaw);
                    CoreEngine.ConfigureStartupShortcut(opts.InstallDir, false, AppendRaw);
                    if (rc == 0)
                    {
                        AddJournalEntry("ok", _ru ? "AgArmor полностью удалён" : "AgArmor uninstalled", _ru ? "Оригинальные файлы Antigravity восстановлены, прокси остановлен" : "Original Antigravity files restored, proxy stopped", true);
                        SetProgress(1.0, _ru ? "AgArmor удалён; оригиналы восстановлены." : "AgArmor uninstalled; pristine files restored.");
                    }
                    else
                    {
                        AddJournalEntry("warn", _ru ? "Удаление с предупреждениями" : "Uninstall completed with warnings", _ru ? "Проверьте «Тех. лог»" : "Inspect Raw Log for details", true);
                        SetProgress(1.0, _ru ? "Удаление завершено с замечаниями." : "Uninstall finished with warnings.");
                    }
                }
                catch (Exception ex)
                {
                    AppendRaw("[ERROR] " + ex.Message);
                    AddJournalEntry("err", _ru ? "Ошибка удаления" : "Uninstall error", ex.Message, true);
                    SetProgress(0.0, ex.Message);
                }
                finally
                {
                    Dispatcher.BeginInvoke(new Action(delegate { SetBusy(false); RefreshEnvironmentAsync(); }));
                }
            });
        }

        private void StartAgPatchAction()
        {
            if (_busy) return;
            AppOptions opts = ReadOptions();
            SetBusy(true);
            SwitchTab(1, true);
            ClearJournal();
            SetProgress(0.25, _ru ? "Запуск AGPatch v3.0.0 (IDE + CLI)..." : "Running AGPatch v3.0.0 (IDE + CLI)...");
            AddJournalEntry("info",
                _ru ? "Запуск AGPatch v3.0.0" : "Starting AGPatch v3.0.0",
                _ru ? "Поиск и патчинг Antigravity IDE (language_server.exe) и CLI (agy.exe)..." : "Scanning and patching Antigravity IDE (language_server.exe) and CLI (agy.exe)...",
                true);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    string exe = CoreEngine.EnsureAgPatchExe(opts.InstallDir);
                    AppendRaw("AGPatch executable: " + exe);
                    string o, e;
                    int rc = CoreEngine.RunProcess(exe, "--all --json", System.IO.Path.GetDirectoryName(exe), out o, out e, AppendRaw);
                    AgPatchRunSummary sum = CoreEngine.ParseAgPatchJson(o);

                    int foundCount = 0;
                    int okCount = 0;
                    if (sum.Parsed && sum.Targets.Count > 0)
                    {
                        for (int i = 0; i < sum.Targets.Count; i++)
                        {
                            AgPatchTargetInfo ti = sum.Targets[i];
                            string title = (ti.Kind == "cli") ? "Antigravity CLI (agy.exe)" : "Antigravity IDE (language_server.exe)";

                            if (!ti.Exists)
                            {
                                AddJournalEntry("info", title, _ru ? "Не установлен — пропущено" : "Not installed — skipped", true);
                                continue;
                            }
                            foundCount++;
                            int total = ti.PatchedCount + ti.StockCount;
                            string msStr = ((int)Math.Round(ti.ScanMs)).ToString(CultureInfo.InvariantCulture) + " ms";
                            if (ti.ExitCode == 0 && ti.Status == "patched")
                            {
                                okCount++;
                                string detail = (_ru ? "Пропатчено " : "Patched ") + ti.PatchedCount + "/" + total
                                    + " (" + ti.Engine + ", " + msStr + ")"
                                    + (ti.BackupCreated ? (_ru ? " · создан бэкап .orig" : " · .orig backup created") : "");
                                AddJournalEntry("ok", title, detail, true);
                            }
                            else
                            {
                                AddJournalEntry("err", title, !string.IsNullOrEmpty(ti.Message) ? ti.Message : (_ru ? "Ошибка патчинга (код " + ti.ExitCode + ")" : "Patch failed (exit " + ti.ExitCode + ")"), true);
                            }
                        }
                    }

                    if (foundCount == 0)
                    {
                        AddJournalEntry("warn",
                            _ru ? "Цели не найдены" : "No targets found",
                            _ru ? "Не найдены ни language_server.exe, ни agy.exe" : "Neither language_server.exe nor agy.exe was found",
                            true);
                        SetProgress(0.0, _ru ? "AGPatch: бинарники не найдены." : "AGPatch: no target binaries found.");
                    }
                    else if (okCount == foundCount)
                    {
                        SetProgress(1.0, _ru ? "AGPatch завершён: " + okCount + "/" + foundCount + " целей готовы." : "AGPatch complete: " + okCount + "/" + foundCount + " targets patched.");
                    }
                    else
                    {
                        SetProgress(1.0, _ru ? "AGPatch завершён с предупреждениями (код " + rc + ")." : "AGPatch finished with warnings (exit " + rc + ").");
                    }
                }
                catch (Exception ex)
                {
                    AppendRaw("[ERROR] " + ex.Message);
                    AddJournalEntry("err", _ru ? "Ошибка AGPatch" : "AGPatch error", ex.Message, true);
                    SetProgress(0.0, ex.Message);
                }
                finally
                {
                    Dispatcher.BeginInvoke(new Action(delegate { SetBusy(false); RefreshEnvironmentAsync(); }));
                }
            });
        }

        private void StartAgPatchRestoreAction()
        {
            if (_busy) return;
            MessageBoxResult ans = MessageBox.Show(
                _ru ? "Откатить AGPatch и восстановить оригинальные .orig бэкапы для Antigravity IDE и CLI?"
                    : "Restore original .orig stock backups created by AGPatch for Antigravity IDE and CLI?",
                "AGPatch", MessageBoxButton.YesNo, MessageBoxImage.Question);
            if (ans != MessageBoxResult.Yes) return;

            AppOptions opts = ReadOptions();
            SetBusy(true);
            SwitchTab(1, true);
            ClearJournal();
            SetProgress(0.30, _ru ? "Восстановление бэкапов AGPatch..." : "Restoring AGPatch backups...");
            AddJournalEntry("info",
                _ru ? "Откат AGPatch" : "Restoring AGPatch backups",
                _ru ? "Возврат оригинальных бинарников из .orig..." : "Restoring original binaries from .orig...",
                true);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    string exe = CoreEngine.EnsureAgPatchExe(opts.InstallDir);
                    string o, e;
                    CoreEngine.RunProcess(exe, "--all --restore --json", System.IO.Path.GetDirectoryName(exe), out o, out e, AppendRaw);
                    AgPatchRunSummary sum = CoreEngine.ParseAgPatchJson(o);

                    int restored = 0;
                    int found = 0;
                    if (sum.Parsed && sum.Targets.Count > 0)
                    {
                        for (int i = 0; i < sum.Targets.Count; i++)
                        {
                            AgPatchTargetInfo ti = sum.Targets[i];
                            string title = (ti.Kind == "cli") ? "Antigravity CLI (agy.exe)" : "Antigravity IDE (language_server.exe)";
                            if (!ti.Exists)
                            {
                                AddJournalEntry("info", title, _ru ? "Не установлен — пропущено" : "Not installed — skipped", true);
                                continue;
                            }
                            found++;
                            if (ti.ExitCode == 0)
                            {
                                restored++;
                                AddJournalEntry("ok", title, !string.IsNullOrEmpty(ti.Message) ? ti.Message : (_ru ? "Восстановлен из .orig" : "Restored from .orig"), true);
                            }
                            else
                            {
                                AddJournalEntry("warn", title, !string.IsNullOrEmpty(ti.Message) ? ti.Message : (_ru ? "Нет подходящего .orig бэкапа" : "No matching .orig backup"), true);
                            }
                        }
                    }

                    SetProgress(1.0, (found > 0 && restored == found)
                        ? (_ru ? "AGPatch откачен: оригиналы восстановлены." : "AGPatch restored: original binaries recovered.")
                        : (_ru ? "Откат AGPatch завершён (проверьте журнал)." : "AGPatch restore finished (check Activity)."));
                }
                catch (Exception ex)
                {
                    AppendRaw("[ERROR] " + ex.Message);
                    AddJournalEntry("err", _ru ? "Ошибка отката AGPatch" : "AGPatch restore error", ex.Message, true);
                    SetProgress(0.0, ex.Message);
                }
                finally
                {
                    Dispatcher.BeginInvoke(new Action(delegate { SetBusy(false); RefreshEnvironmentAsync(); }));
                }
            });
        }
    }
}

using System.Globalization;

namespace HistoryEngine.Windows;

/// <summary>The window's own words, in the language the pages were last read in, or that of Windows before that.</summary>
internal static class Words
{
    /// <summary>A two-letter language. Any other than French is answered in English.</summary>
    public static string Language { get; set; } = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;

    public static string File => Say("&File", "&Fichier");
    public static string OpenFolder => Say("&Open another worlds folder…", "&Ouvrir un autre dossier de mondes…");
    public static string ShowFolder => Say("&Show the worlds folder", "&Afficher le dossier des mondes");
    public static string ShowDeleted => Say("Show &deleted worlds", "Afficher les mondes &supprimés");
    public static string Quit => Say("&Quit", "&Quitter");
    public static string View => Say("&View", "Affic&hage");
    public static string Home => Say("&Library", "&Bibliothèque");
    public static string Back => Say("&Back", "&Précédent");
    public static string Reload => Say("&Reload", "Actua&liser");
    public static string FullScreen => Say("&Full screen", "Plein &écran");
    public static string FastGraphics => Say("Use the &fastest graphics card", "Utiliser la carte &graphique la plus rapide");
    public static string Help => Say("&Help", "&Aide");
    public static string About => Say("&About Historia Extera", "À &propos de Historia Extera");
    public static string Licences => Say("&Licences", "&Licences");
    public static string Loading => Say("Opening…", "Ouverture…");

    public static string WhereAreWorlds => Say("Where should your worlds be kept?", "Où ranger vos mondes ?");
    public static string WhereAreWorldsMore => Say(
        "Worlds already in the folder are listed, and new ones are saved there. You can change it later in the File menu.",
        "Les mondes déjà présents dans le dossier sont listés, et les nouveaux y sont enregistrés. Vous pourrez en changer dans le menu Fichier.");
    public static string UseThisFolder => Say("Use this folder", "Utiliser ce dossier");
    public static string ChooseFolder => Say("Choose another folder…", "Choisir un autre dossier…");
    public static string PickFolder => Say("Choose the folder of worlds", "Choisissez le dossier des mondes");

    public static string WorldInProgress => Say("A world is being made", "Un monde est en cours de création");
    public static string QuitLosesIt => Say(
        "Quitting now throws it away. To keep the years already simulated, go back and choose to save it early.",
        "Quitter maintenant l'abandonne. Pour garder les années déjà simulées, revenez et choisissez de l'enregistrer plus tôt.");
    public static string QuitAnyway => Say("Quit anyway", "Quitter quand même");
    public static string GoBack => Say("Go back", "Revenir");
    public static string FolderBusy => Say(
        "Wait until it is finished before opening another folder.", "Attendez qu'il soit terminé avant d'ouvrir un autre dossier.");
    public static string NextStart => Say(
        "This takes effect the next time Historia Extera is opened.", "Ce réglage prendra effet au prochain démarrage de Historia Extera.");
    public static string PageStopped => Say(
        "The page stopped working. It may have run out of memory. Reload it?",
        "La page s'est arrêtée. Elle a peut-être manqué de mémoire. La recharger ?");
    public static string NoWebView => Say("A Windows component is missing", "Un composant de Windows manque");
    public static string NoWebViewMore => Say(
        "Historia Extera shows its pages with Microsoft Edge WebView2, which comes with Windows 11 and most copies of Windows 10. Install it from Microsoft, then open Historia Extera again.",
        "Historia Extera affiche ses pages avec Microsoft Edge WebView2, présent dans Windows 11 et la plupart des Windows 10. Installez-le depuis le site de Microsoft, puis rouvrez Historia Extera.");
    public static string GetWebView => Say("Open Microsoft's page", "Ouvrir la page de Microsoft");
    public static string NoViewer => Say(
        "The “viewer” folder is missing beside the program. Unzip the whole archive before opening it.",
        "Le dossier « viewer » manque à côté du programme. Décompressez toute l'archive avant de l'ouvrir.");

    public static string FolderGone(string folder) => Say(
        $"The folder used last time is not there: {folder}", $"Le dossier utilisé la dernière fois est introuvable : {folder}");

    public static string AboutText(string version, string webView) => Say(
        $"Version {version}\nPages shown by WebView2 {webView}\n\nFree software under the GNU Affero General Public License, version 3. Copyright (C) 2026 Leandro G. Almeida.",
        $"Version {version}\nPages affichées par WebView2 {webView}\n\nLogiciel libre sous licence GNU Affero General Public License, version 3. Copyright (C) 2026 Leandro G. Almeida.");

    private static string Say(string english, string french) => Language == "fr" ? french : english;
}

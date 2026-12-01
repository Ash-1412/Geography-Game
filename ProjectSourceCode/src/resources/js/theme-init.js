// Apply the saved theme before CSS loads so pages do not flash in the wrong mode.
(function () {
    var theme = "light";
    try {
        var saved = localStorage.getItem("geo-game-theme");
        if (saved === "light" || saved === "dark") {
            theme = saved;
        } else if (window.matchMedia &&
                   window.matchMedia("(prefers-color-scheme: dark)").matches) {
            theme = "dark";
        }
    } catch (error) {
        // Storage may be blocked; light mode remains usable.
        if (window.matchMedia &&
            window.matchMedia("(prefers-color-scheme: dark)").matches) {
            theme = "dark";
        }
    }
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
}());

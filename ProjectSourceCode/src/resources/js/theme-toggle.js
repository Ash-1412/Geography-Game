// A single click switches themes; saved preference is shared by every page.
(function () {
    function updateButton() {
        var button = document.getElementById("theme-toggle");
        var dark = document.documentElement.dataset.theme === "dark";
        var label = dark ? "Switch to light mode" : "Switch to dark mode";

        if (button) {
            button.setAttribute("aria-label", label);
            button.setAttribute("data-tooltip", label);
        }
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", dark ? "#10272e" : "#1d3d42");
    }

    function setTheme(theme) {
        document.documentElement.dataset.theme = theme;
        document.documentElement.style.colorScheme = theme;
        updateButton();
    }

    document.addEventListener("DOMContentLoaded", function () {
        var button = document.getElementById("theme-toggle");
        updateButton();
        if (!button) return;

        button.addEventListener("click", function () {
            var next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
            setTheme(next);
            try { localStorage.setItem("geo-game-theme", next); } catch (error) {}
        });

        // A change made in another tab updates this tab without saving again.
        window.addEventListener("storage", function (event) {
            if (event.key === "geo-game-theme" &&
                (event.newValue === "light" || event.newValue === "dark")) {
                setTheme(event.newValue);
            }
        });
    });
}());

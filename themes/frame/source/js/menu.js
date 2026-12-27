var menuClosingTimer = null;
var menuHoverListenerBound = false;

function bindMenuHoverReset(menuButton) {
    if (menuHoverListenerBound || !menuButton) return;
    menuHoverListenerBound = true;
    menuButton.addEventListener("mouseleave", function () {
      menuButton.classList.remove("is-hover-locked");
    });
}

function toggleMenu() {
    var menuList = document.getElementsByClassName("menu-list")[0];
    var menuButton = document.getElementById("menu-btn");
    var siteNav = menuList ? menuList.closest(".site-nav") : null;
    if (!menuList || !menuButton) return;

    bindMenuHoverReset(menuButton);

    var isOpen = menuButton.classList.contains("is-open") || menuList.classList.contains("active");

    if (menuClosingTimer) {
      window.clearTimeout(menuClosingTimer);
      menuClosingTimer = null;
    }

    if (isOpen) {
      menuList.classList.remove("active");
      menuButton.classList.remove("is-open");
      menuButton.classList.remove("is-hover-locked");
      menuButton.classList.add("is-closing");
      menuButton.setAttribute("aria-expanded", "false");
      if (siteNav) siteNav.classList.remove("is-open");
      menuClosingTimer = window.setTimeout(function () {
        menuButton.classList.remove("is-closing");
        menuClosingTimer = null;
      }, 260);
    } else {
      menuButton.classList.remove("is-closing");
      if (menuButton.matches && menuButton.matches(":hover")) {
        menuButton.classList.add("is-hover-locked");
      } else {
        menuButton.classList.remove("is-hover-locked");
      }
      menuList.classList.add("active");
      menuButton.classList.add("is-open");
      menuButton.setAttribute("aria-expanded", "true");
      if (siteNav) siteNav.classList.add("is-open");
    }
}

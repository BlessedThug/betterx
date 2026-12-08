(function() {
    const headerEl = document.getElementById('main-header');
    if (!headerEl) return; // если шапки нет на странице - выходим

    let lastScrollTop = 0;
    window.addEventListener('scroll', () => {
        const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
        
        if (scrollTop > lastScrollTop && scrollTop > 50) {
            headerEl.classList.add('header-hidden');
        } else {
            headerEl.classList.remove('header-hidden');
        }
        lastScrollTop = scrollTop;
    }, { passive: true });
})();
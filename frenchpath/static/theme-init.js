(function () {
	var LIGHT = '#f7f3ec';
	var DARK = '#14110f';
	var stored = 'system';
	try {
		var value = window.localStorage.getItem('frenchpath:theme');
		if (value === 'light' || value === 'dark' || value === 'system') stored = value;
	} catch {
		// Private browsing or blocked storage: fall back to OS preference.
	}
	var prefersDark =
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-color-scheme: dark)').matches;
	var dark = stored === 'dark' || (stored === 'system' && prefersDark);
	var root = document.documentElement;
	root.classList.remove('light', 'dark');
	root.classList.add(dark ? 'dark' : 'light');
	var metas = document.querySelectorAll('meta[name="theme-color"]');
	for (var i = 0; i < metas.length; i++) {
		metas[i].setAttribute('content', dark ? DARK : LIGHT);
	}
})();

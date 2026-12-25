// Old browsers: says so and links to the previous version of the reader. Written in ES5 and copied as it is.
(function () {
	'use strict';
	// Bibi asks for Chrome 103, Firefox 113 or Safari 16.4: the first ones with DecompressionStream('deflate-raw').
	var recent = false;
	try { recent = typeof DecompressionStream === 'function' && !!new DecompressionStream('deflate-raw'); } catch (e) {}
	if (recent) return;

	var fr = /^fr/i.test(navigator.language || navigator.userLanguage || '');
	var bar = document.createElement('div');
	bar.id = 'bibi-old-browser';
	bar.lang = fr ? 'fr' : 'en';
	bar.setAttribute('role', 'alert');
	bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;padding:14px 16px;background:#fff3c4;color:#222;border-top:2px solid #8b3a2b;font:16px/1.45 sans-serif;text-align:center;';
	bar.appendChild(document.createTextNode(fr
		? 'Votre navigateur est trop ancien pour cette version du lecteur. '
		: 'Your browser is too old for this version of the reader. '));
	var a = document.createElement('a');
	a.href = 'ancienne-version/' + (window.location.search || '');
	a.style.cssText = 'color:#0b3d91;font-weight:bold;text-decoration:underline;';
	a.appendChild(document.createTextNode(fr
		? 'Ouvrir l\u2019ancienne version (vos marque-pages y sont aussi)'
		: 'Open the previous version (your bookmarks are there too)'));
	bar.appendChild(a);
	// Not in <body>: the home page makes everything behind it inert, and the link would not answer.
	document.documentElement.appendChild(bar);
})();

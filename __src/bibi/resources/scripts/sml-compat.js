/*!
 *
 *  # sML compatibility layer for Bibi
 *
 *  Bibi 1.2.0 was written against sML.js 1.0.x. sML.js 3 keeps the modern parts (OS / browser
 *  detection through User-Agent Client Hints, fullscreen helper, create, hatch, clone...) but
 *  drops or changes the API of several helpers Bibi relies on. This module takes sML.js 3 as the
 *  base and re-implements, with current web APIs, exactly the 1.0.x behaviour Bibi expects:
 *
 *  - removed in 3.0 : limitMin, limitMax, limitMinMax, applyRtL (+ apply, applyLtR), replaceClass,
 *                     getCoord (+ Coords), CustomEvents, Scroller / scrollTo (+ Easing), Cookies,
 *                     Ranges, preventDefault, stopPropagation
 *  - made CSP-safe   : clone (used new Function, blocked without 'unsafe-eval')
 *  - changed in 3.0 : forEach (was curried), edit (mutated its arguments), style (returned later,
 *                     broke on arrays), insertCSSRule / appendCSSRule / deleteCSSRule (took a
 *                     selector and declarations, not a whole rule string)
 *
 *  Based on sML.js : © Satoru Matsushima - https://github.com/satorumurmur/sML.js / MIT License
 *
 */

import sML from 'sml.js';


// ---- Objects ---------------------------------------------------------------------------------------------------------

// sML 1.0 and 3.0 both build the clone with `new Function()`, which a Content-Security-Policy without 'unsafe-eval'
// (bibi/.htaccess) blocks: reopening a book with a saved position then stopped loading. Same result, no eval.
sML.clone = (Obj) => Object.create(Obj);


// ---- Numbers ---------------------------------------------------------------------------------------------------------

sML.limitMin    = (Num, Min     ) => (Num < Min) ? Min : Num;
sML.limitMax    = (Num,      Max) => (Max < Num) ? Max : Num;
sML.limitMinMax = (Num, Min, Max) => sML.clamp(Min, Num, Max);


// ---- Collections / objects ------------------------------------------------------------------------------------------

// 1.0.x form: sML.forEach(Collection)(fun[, This]) — the 3.0 form sML.forEach(Collection, fun[, This]) keeps working.
const forEach3 = sML.forEach;
sML.forEach = function(Col, fun, This) {
    if(arguments.length > 1) return forEach3(Col, fun, This);
    return (fun, This = self) => forEach3(Col, fun, This);
};

sML.apply = (Par = {}, ExceptFunctions) => {
    if(Par.From && Par.To) for(const Pro in Par.From) {
        if(ExceptFunctions && (typeof Par.To[Pro] == 'function' || typeof Par.From[Pro] == 'function')) continue;
        Par.To[Pro] = Par.From[Pro];
    }
    return Par.To;
};
sML.applyLtR = (From, To, ExceptFunctions) => sML.apply({ From, To }, ExceptFunctions);
sML.applyRtL = (To, From, ExceptFunctions) => sML.apply({ From, To }, ExceptFunctions);

// Unlike 3.0, never alters the property sets it is given (Bibi reuses some of them).
sML.edit = (Obj, ...ProSets) => {
    const IsElement = !!Obj.tagName;
    for(const ProSet of ProSets) {
        if(!ProSet) continue;
        for(const Pro in ProSet) if(!IsElement || (Pro != 'data' && Pro != 'on' && Pro != 'style')) Obj[Pro] = ProSet[Pro];
        if(!IsElement) continue;
        if(ProSet.data ) for(const DN in ProSet.data) Obj.setAttribute('data-' + DN, ProSet.data[DN]);
        if(ProSet.on   ) for(const EN in ProSet.on  ) Obj.addEventListener(EN, ProSet.on[EN]);
        if(ProSet.style) sML.style(Obj, ProSet.style);
    }
    return Obj;
};


// ---- DOM / CSS ------------------------------------------------------------------------------------------------------

sML.replaceClass = (Ele, Old, New) => {
    if(Old) Ele.classList.remove(Old);
    if(New) Ele.classList.add(New);
};

// Applies the styles synchronously (Bibi reads layout right after), also to arrays of elements.
sML.style = (Ele, ...Stys) => {
    for(const E of Array.isArray(Ele) ? Ele : [Ele]) for(const Sty of Stys) {
        if(!Sty) continue;
        if(typeof Sty == 'string') { E.style.cssText += ';' + Sty; continue; }
        for(const Pro in Sty) Pro.startsWith('--') ? E.style.setProperty(Pro, Sty[Pro]) : (E.style[Pro] = Sty[Pro]);
    }
    return Promise.resolve();
};

const StyleSheets = new WeakMap();
const getStyleSheet = (Doc = document) => {
    if(!Doc.documentElement) return null;
    let Sheet = StyleSheets.get(Doc);
    if(!Sheet || !Sheet.ownerNode || !Sheet.ownerNode.isConnected) {
        const Ele = Doc.createElement('style');
        (Doc.head || Doc.documentElement).appendChild(Ele);
        StyleSheets.set(Doc, Sheet = Ele.sheet);
    }
    return Sheet;
};
const isDocument = (X) => !!(X && X.nodeType === 9);
const toRule = (Sel, Sty) => (Array.isArray(Sel) ? Sel.join(', ') : Sel) + ' { ' + (Array.isArray(Sty) ? Sty.join(' ') : Sty) + ' }';

// sML.insertCSSRule([Doc,] Selector(s), Declarations, Index) → CSSRule
sML.insertCSSRule = (...Args) => {
    const Doc = isDocument(Args[0]) ? Args.shift() : document;
    const [Sel, Sty, Ind] = Args, Sheet = getStyleSheet(Doc);
    const l = Sheet.cssRules.length;
    const i = !Number.isInteger(Ind) || !Ind ? 0 : Ind < 0 ? Math.max(0, l + 1 + Ind) : Math.min(Ind, l);
    Sheet.insertRule(toRule(Sel, Sty), i);
    return Sheet.cssRules[i];
};

// sML.appendCSSRule([Doc,] Selector(s), Declarations) → CSSRule
sML.appendCSSRule = (...Args) => {
    const Doc = isDocument(Args[0]) ? Args.shift() : document;
    const [Sel, Sty] = Args, Sheet = getStyleSheet(Doc), i = Sheet.cssRules.length;
    Sheet.insertRule(toRule(Sel, Sty), i);
    return Sheet.cssRules[i];
};

// sML.deleteCSSRule([Doc,] CSSRule) — the rule object returned by insert/appendCSSRule.
sML.deleteCSSRule = (...Args) => {
    const Doc = isDocument(Args[0]) ? Args.shift() : document;
    const [CSR] = Args, Sheet = getStyleSheet(Doc);
    if(!CSR) return;
    for(let i = Sheet.cssRules.length - 1; i >= 0; i--) if(Sheet.cssRules[i] === CSR) return Sheet.deleteRule(i);
};


// ---- Coordinates ----------------------------------------------------------------------------------------------------

sML.Coords = {
    getElementCoord: (Ele) => {
        let X = Ele.offsetLeft, Y = Ele.offsetTop;
        while(Ele.offsetParent) Ele = Ele.offsetParent, X += Ele.offsetLeft, Y += Ele.offsetTop;
        return { X, Y };
    },
    getScrollCoord: (Obj) => (!Obj || Obj === window) ? { X: window.scrollX, Y: window.scrollY } : { X: Obj.scrollLeft, Y: Obj.scrollTop },
    getCoord: function(Obj) {
        const Root = document.documentElement;
        let XY, Width, Height;
             if(Obj && Obj.tagName) XY = this.getElementCoord(Obj), Width = Obj.offsetWidth,   Height = Obj.offsetHeight;
        else if(Obj === window)     XY = this.getScrollCoord(),     Width = Root.offsetWidth,  Height = Root.offsetHeight;
        else if(Obj === document)   XY = { X: 0, Y: 0 },            Width = Root.scrollWidth,  Height = Root.scrollHeight;
        else if(Obj === screen)     XY = { X: 0, Y: 0 },            Width = screen.availWidth, Height = screen.availHeight;
        else return null;
        return { X: XY.X, Y: XY.Y, Top: XY.Y, Right: XY.X + Width, Bottom: XY.Y + Height, Left: XY.X, Width, Height };
    }
};
sML.getCoord = (Obj) => sML.Coords.getCoord(Obj);


// ---- Events ---------------------------------------------------------------------------------------------------------

sML.preventDefault  = (Eve) => Eve.preventDefault();
sML.stopPropagation = (Eve) => Eve.stopPropagation();

// Named custom events ("prefix:name") on a target (document by default):
// add/remove = DOM listeners receiving event.detail; bind/unbind = listeners awaited by dispatch().
sML.CustomEvents = function(Prefix = 'sml') {
    const NameRE = new RegExp('^' + Prefix + ':[\\w\\-:]+$');
    const Wrappers = new WeakMap(), Bound = new WeakMap();
    const parse = (Args) => Args.length > 2 ? [Args[0], Args[1], Args[2]] : [document, Args[0], Args[1]];
    const spread = (method, Tar, Nam, fun) => {
        if(Array.isArray(Tar)) return Tar.forEach(T => method(T, Nam, fun)) || fun;
        if(Array.isArray(Nam)) return Nam.forEach(N => method(Tar, N, fun)) || fun;
        if(Array.isArray(fun)) return fun.forEach(f => method(Tar, Nam, f)) || fun;
        return (typeof Tar == 'object' && Tar && NameRE.test(Nam) && typeof fun == 'function') ? null : false;
    };
    const boundList = (Tar, Nam) => { let M = Bound.get(Tar); if(!M) Bound.set(Tar, M = new Map()); if(!M.has(Nam)) M.set(Nam, []); return M.get(Nam); };
    this.add = (...Args) => { const [Tar, Nam, fun] = parse(Args), S = spread(this.add, Tar, Nam, fun); if(S !== null) return S;
        if(!Wrappers.has(fun)) Wrappers.set(fun, (Eve) => fun.call(Tar, Eve.detail));
        Tar.addEventListener(Nam, Wrappers.get(fun));
        return fun;
    };
    this.remove = (...Args) => { const [Tar, Nam, fun] = parse(Args), S = spread(this.remove, Tar, Nam, fun); if(S !== null) return S;
        if(Wrappers.has(fun)) Tar.removeEventListener(Nam, Wrappers.get(fun));
        return fun;
    };
    this.bind = (...Args) => { const [Tar, Nam, fun] = parse(Args), S = spread(this.bind, Tar, Nam, fun); if(S !== null) return S;
        const List = boundList(Tar, Nam), i = List.indexOf(fun); if(i >= 0) List.splice(i, 1);
        List.push(fun);
        return fun;
    };
    this.unbind = (...Args) => { const [Tar, Nam, fun] = parse(Args), S = spread(this.unbind, Tar, Nam, fun); if(S !== null) return S;
        const List = boundList(Tar, Nam), i = List.indexOf(fun); if(i >= 0) List.splice(i, 1);
        return fun;
    };
    this.dispatch = (...Args) => { let Tar = document, Nam = Args[0], Det = Args[1];
        if(Array.isArray(Args[0])) return Promise.allSettled(Args[0].map(N => this.dispatch(N, Args[1], Args[2])));
        if(typeof Args[0] == 'object' && Args[0]) {
            if(Array.isArray(Args[1])) return Promise.allSettled(Args[1].map(N => this.dispatch(Args[0], N, Args[2])));
            Tar = Args[0], Nam = Args[1], Det = Args[2];
        }
        if(!NameRE.test(Nam)) return Promise.reject();
        const Listeners = Bound.get(Tar)?.get(Nam) || [];
        const Ret = Promise.allSettled(Listeners.slice().map(fun => Promise.resolve(fun.call(Tar, Det))));
        Tar.dispatchEvent(new CustomEvent(Nam, { detail: Det }));
        return Ret;
    };
    return this;
};


// ---- Scrolling ------------------------------------------------------------------------------------------------------

sML.Easing = {
    linear:         (P) => P,
    easeInQuad:     (P) => P * P,
    easeOutQuad:    (P) => 1 - (1 - P) * (1 - P),
    easeInOutQuad:  (P) => P < 0.5 ? 2 * P * P : 1 - Math.pow(-2 * P + 2, 2) / 2,
    easeInCubic:    (P) => P * P * P,
    easeOutCubic:   (P) => 1 - Math.pow(1 - P, 3),
    easeInOutCubic: (P) => P < 0.5 ? 4 * P * P * P : 1 - Math.pow(-2 * P + 2, 3) / 2,
    easeOutExpo:    (P) => P === 1 ? 1 : 1 - Math.pow(2, -10 * P)
};

const UserScrollEvents = ['keydown', 'mousedown', 'touchstart', 'wheel'];

// sML.scrollTo({ Frame, X, Y } | Y, { Duration = 100, ease, ForceScroll }) → Promise
// Rejected when the user interrupts it (unless ForceScroll); sML.Scroller.Scrolling.cancel() interrupts it too.
sML.Scroller = {
    Scrolling: undefined,
    scrollTo: function(FXY, Opt = {}) {
        const Frame = (FXY && FXY.Frame instanceof HTMLElement) ? FXY.Frame : window;
        if(this.Scrolling) this.Scrolling.cancel();
        const setScroll = Frame === window ? (X, Y) => window.scrollTo(X, Y) : (X, Y) => { Frame.scrollLeft = X; Frame.scrollTop = Y; };
        const Start = sML.Coords.getScrollCoord(Frame);
        const Target = typeof FXY == 'number' ? { Y: FXY } : FXY ? { X: FXY.X, Y: FXY.Y } : {};
        if(typeof Target.X != 'number') Target.X = Start.X;
        if(typeof Target.Y != 'number') Target.Y = Start.Y;
        const Duration = (typeof Opt.Duration == 'number' && Opt.Duration >= 0) ? Opt.Duration : 100;
        if(!Duration) return Promise.resolve(setScroll(Target.X, Target.Y));
        const ease = typeof Opt.ease == 'function' ? Opt.ease : (sML.Easing[Opt.ease] || sML.Easing.linear);
        const Listener = Opt.ForceScroll ? sML.preventDefault : () => Stg.cancel();
        const Options = Opt.ForceScroll ? { passive: false } : { passive: true };
        const listen   = () => UserScrollEvents.forEach(EN => Frame.addEventListener(   EN, Listener, Options));
        const unlisten = () => UserScrollEvents.forEach(EN => Frame.removeEventListener(EN, Listener, Options));
        const Stg = {};
        return new Promise((resolve, reject) => {
            // requestAnimationFrame is paused while the tab is hidden: in a background tab, a page turn (and opening a
            // book, which waits for its first scroll) would never finish. Hidden → plain timers, like sML 1.0.
            let Frame_ = 0, Timer_ = 0;
            const StartedOn = performance.now();
            const next = () => { if(document.hidden) Timer_ = setTimeout(() => step(performance.now()), 16); else Frame_ = requestAnimationFrame(step); };
            const finish = () => { cancelAnimationFrame(Frame_); clearTimeout(Timer_); unlisten(); if(this.Scrolling === Stg) this.Scrolling = undefined; };
            Stg.cancel = () => { finish(); reject(); };
            const step = (Now) => {
                const Progress = Math.min((Now - StartedOn) / Duration, 1);
                if(Progress >= 1) { setScroll(Target.X, Target.Y); finish(); return resolve(); }
                const Eased = ease(Progress);
                setScroll(Math.round(Start.X + (Target.X - Start.X) * Eased), Math.round(Start.Y + (Target.Y - Start.Y) * Eased));
                next();
            };
            this.Scrolling = Stg;
            listen();
            next();
        });
    }
};
sML.scrollTo = (FXY, Opt) => sML.Scroller.scrollTo(FXY, Opt);


// ---- Cookies --------------------------------------------------------------------------------------------------------

sML.Cookies = {
    read: (Name) => {
        if(typeof Name != 'string' || !Name) return '';
        const Key = encodeURIComponent(Name) + '=';
        const Part = document.cookie.split('; ').find(P => P.startsWith(Key));
        return Part ? decodeURIComponent(Part.slice(Key.length)) : '';
    },
    write: (Name, Value, Opt) => {
        if(!Name || typeof Name != 'string' || typeof Value != 'string') return false;
        Opt = typeof Opt == 'object' && Opt ? Opt : {};
        const Path    = typeof Opt.Path    == 'string' ? Opt.Path    : location.pathname.replace(/[^\/]+$/, '');
        const Expires = typeof Opt.Expires == 'number' ? Opt.Expires : 86400000; // a day
        document.cookie = [
            encodeURIComponent(Name) + '=' + encodeURIComponent(Value),
            'path=' + Path,
            'expires=' + new Date(Date.now() + Expires).toUTCString(),
            'SameSite=Lax'
        ].concat(location.protocol == 'https:' ? ['Secure'] : []).join('; ');
        return document.cookie;
    }
};


// ---- Ranges (text selection) ----------------------------------------------------------------------------------------

sML.Ranges = {
    selectRange: (Ran) => {
        if(!Ran || !Ran.commonAncestorContainer) return null;
        const Sel = Ran.commonAncestorContainer.ownerDocument.defaultView.getSelection();
        Sel.removeAllRanges();
        Sel.addRange(Ran);
        return Ran;
    },
    // Sides: { Start: { Node, Index | Text }, End: { Node, Index | Text } }
    getRange: (Sides) => {
        if(!Sides || typeof Sides != 'object' || !Sides.Start || !Sides.End) return null;
        const { Start, End } = Sides, Ran = Start.Node.ownerDocument.createRange();
        Ran.setStart(Start.Node, typeof Start.Index == 'number' ? Start.Index : Start.Node.textContent.indexOf(Start.Text));
        Ran.setEnd(    End.Node, typeof   End.Index == 'number' ?   End.Index :   End.Node.textContent.indexOf(End.Text) + End.Text.length);
        return Ran;
    }
};


export default sML;

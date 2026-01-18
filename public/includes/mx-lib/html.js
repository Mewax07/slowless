export default class Html {
    /**
     * @type {HTMLElement}
     */
    elm;

    /**
     * @param {HTMLElement|string|Html} [elm="div"]
     */
    constructor(elm = "div") {
        if (elm instanceof Html) {
            this.elm = elm.elm;
        } else if (elm instanceof HTMLElement) {
            this.elm = elm;
        } else {
            this.elm = document.createElement(elm);
        }
    }

    /**
     * @param {string} val
     * @returns {Html}
     */
    text(val) {
        this.elm.innerText = val;
        return this;
    }

    /**
     * @param {string} val
     * @returns {Html}
     */
    html(val) {
        this.elm.innerHTML = val;
        return this;
    }

    /**
     * @param {string} val
     * @returns {Html}
     */
    outerText(val) {
        this.elm.outerText = val;
        return this;
    }

    /**
     * @param {string} val
     * @returns {Html}
     */
    outerHtml(val) {
        this.elm.outerHTML = val;
        return this;
    }

    /**
     * @returns {Html}
     */
    clear() {
        this.elm.innerHTML = "";
        return this;
    }

    /**
     * @returns {Html}
     */
    cleanup() {
        this.elm.remove();
        return this;
    }

    /**
     * @param {string} selector
     * @returns {HTMLElement|null}
     */
    query(selector) {
        return this.elm.querySelector(selector);
    }

    /**
     * @param {string} selector
     * @returns {Html|null}
     */
    qs(selector) {
        const found = this.elm.querySelector(selector);
        return found ? new Html(found) : null;
    }

    /**
     * @param {string} selector
     * @returns {Html[]|null}
     */
    qsa(selector) {
        const list = this.elm.querySelectorAll(selector);
        return list.length ? Array.from(list).map((e) => new Html(e)) : null;
    }

    /**
     * @param {string} val
     * @returns {Html}
     */
    id(val) {
        this.elm.id = val;
        return this;
    }

    /**
     * @param {{key:string, obj:string}} data
     * @returns {Html}
     */
    dataset(data) {
        this.elm.dataset[data.key] = data.obj;
        return this;
    }

    /**
     * @param {...string} classes
     * @returns {Html}
     */
    class(...classes) {
        classes.forEach((c) => this.elm.classList.toggle(c));
        return this;
    }

    /**
     * @param {...string} classes
     * @returns {Html}
     */
    classOn(...classes) {
        classes.forEach((c) => this.elm.classList.add(c));
        return this;
    }

    /**
     * @param {...string} classes
     * @returns {Html}
     */
    classOff(...classes) {
        classes.forEach((c) => this.elm.classList.remove(c));
        return this;
    }

    /**
     * @param {{[key:string]:string}} styles
     * @returns {Html}
     */
    style(styles) {
        Object.keys(styles).forEach((key) =>
            this.elm.style.setProperty(key, styles[key])
        );
        return this;
    }

    /**
     * @param {{[key in keyof CSSStyleDeclaration]?:string}} styles
     * @returns {Html}
     */
    styleJs(styles) {
        Object.entries(styles).forEach(([key, value]) => {
            if (value !== undefined && key in this.elm.style) {
                this.elm.style[key] = value;
            }
        });
        return this;
    }

    /**
     * @param {string} ev
     * @param {EventListenerOrEventListenerObject} cb
     * @returns {Html}
     */
    on(ev, cb) {
        this.elm.addEventListener(ev, cb);
        return this;
    }

    /**
     * @param {string} ev
     * @param {EventListenerOrEventListenerObject} cb
     * @returns {Html}
     */
    un(ev, cb) {
        this.elm.removeEventListener(ev, cb);
        return this;
    }

    /**
     * @param {HTMLElement|Html|string} parent
     * @returns {Html}
     */
    appendTo(parent) {
        if (parent instanceof Html) parent.elm.appendChild(this.elm);
        else if (parent instanceof HTMLElement) parent.appendChild(this.elm);
        else document.querySelector(parent)?.appendChild(this.elm);
        return this;
    }

    /**
     * @param {HTMLElement|Html|string} parent
     * @returns {Html}
     */
    prependTo(parent) {
        if (parent instanceof Html) parent.elm.prepend(this.elm);
        else if (parent instanceof HTMLElement) parent.prepend(this.elm);
        else document.querySelector(parent)?.prepend(this.elm);
        return this;
    }

    /**
     * @param {HTMLElement|Html|string} elem
     * @returns {Html}
     */
    append(elem) {
        if (elem instanceof Html) this.elm.appendChild(elem.elm);
        else if (elem instanceof HTMLElement) this.elm.appendChild(elem);
        else if (typeof elem === "string") {
            const newEl = document.createElement(elem);
            this.elm.appendChild(newEl);
            return new Html(newEl);
        }
        return this;
    }

    /**
     * @param {HTMLElement|Html|string} elem
     * @returns {Html}
     */
    prepend(elem) {
        if (elem instanceof Html) this.elm.prepend(elem.elm);
        else if (elem instanceof HTMLElement) this.elm.prepend(elem);
        else if (typeof elem === "string") {
            const newEl = document.createElement(elem);
            this.elm.prepend(newEl);
            return new Html(newEl);
        }
        return this;
    }

    /**
     * @param {...(HTMLElement|Html|string)} elements
     * @returns {Html}
     */
    appendMany(...elements) {
        elements.forEach((e) => this.append(e));
        return this;
    }

    /**
     * @param {...(HTMLElement|Html|string)} elements
     * @returns {Html}
     */
    prependMany(...elements) {
        elements.forEach((e) => this.prepend(e));
        return this;
    }

    /**
     * @param {{[key:string]:string|null|undefined}} obj
     * @returns {Html}
     */
    attr(obj) {
        Object.keys(obj).forEach((key) => {
            const val = obj[key];
            if (val != null) this.elm.setAttribute(key, val);
            else this.elm.removeAttribute(key);
        });
        return this;
    }

    /**
     * @param {string} str
     * @returns {Html}
     */
    val(str) {
        if (
            this.elm instanceof HTMLInputElement ||
            this.elm instanceof HTMLTextAreaElement ||
            this.elm instanceof HTMLSelectElement
        ) {
            this.elm.value = str;
        }
        return this;
    }

    /**
     * @param {string} path
     * @returns {Html}
     */
    src(path) {
        if ("src" in this.elm) {
            this.elm.src = path;
        }
        return this;
    }

    /**
     * @returns {Html[]}
     */
    children() {
        return Array.from(this.elm.children).map((c) => new Html(c));
    }

    /**
     * @returns {Html|null}
     */
    firstChild() {
        return this.elm.firstElementChild
            ? new Html(this.elm.firstElementChild)
            : null;
    }

    /**
     * @returns {string}
     */
    getText() {
        return this.elm.innerText;
    }

    /**
     * @returns {string}
     */
    getHtml() {
        return this.elm.innerHTML;
    }

    /**
     * @returns {string}
     */
    getOuterText() {
        return this.elm.outerText;
    }

    /**
     * @returns {string}
     */
    getOuterHtml() {
        return this.elm.outerHTML;
    }

    /**
     * @returns {string}
     */
    getValue() {
        if (
            this.elm instanceof HTMLInputElement ||
            this.elm instanceof HTMLTextAreaElement ||
            this.elm instanceof HTMLSelectElement
        ) {
            return this.elm.value;
        }
        return "";
    }

    /**
     * @param {HTMLElement} elm
     * @returns {Html}
     */
    swapRef(elm) {
        this.elm = elm;
        return this;
    }

    /**
     * @returns {Html}
     */
    focus() {
        this.elm.focus();
        return this;
    }

    /**
     * @param {string|HTMLElement|Html} elm
     * @returns {Html|null}
     */
    static from(elm) {
        if (elm instanceof Html) return elm;
        if (typeof elm === "string") {
            const found = document.querySelector(elm);
            return found ? new Html(found) : null;
        }
        if (elm instanceof HTMLElement) return new Html(elm);
        return null;
    }

    /**
     * @param {string} selector
     * @returns {Html|null}
     */
    static qs(selector) {
        const found = document.querySelector(selector);
        return found ? new Html(found) : null;
    }

    /**
     * @param {string} selector
     * @returns {Html[]|null}
     */
    static qsa(selector) {
        const list = document.querySelectorAll(selector);
        return list.length ? Array.from(list).map((e) => new Html(e)) : null;
    }
}

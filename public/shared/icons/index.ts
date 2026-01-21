import { Html } from "../html";

const CLASSIC_ICONS = {
    "person-bike": "\uf84a",
};

const BRANDS_ICONS = {
    rust: "\ue07a",
};

type ClassicIcon = keyof typeof CLASSIC_ICONS;
type BrandsIcon = keyof typeof BRANDS_ICONS;

export class Icon {
    static r(name: ClassicIcon) {
        return Icon.create("regular", CLASSIC_ICONS[name]);
    }

    static b(name: BrandsIcon) {
        return Icon.create("brands", BRANDS_ICONS[name]);
    }

    static s(name: ClassicIcon) {
        return Icon.create("solid", CLASSIC_ICONS[name]);
    }

    static t(name: ClassicIcon) {
        return Icon.create("thin", CLASSIC_ICONS[name]);
    }

    static l(name: ClassicIcon) {
        return Icon.create("light", CLASSIC_ICONS[name]);
    }

    private static create(type: string, glyph: string) {
        return new Html("i").class(`fa-${type}`).style(`--fa: "${glyph}"`);
    }
}

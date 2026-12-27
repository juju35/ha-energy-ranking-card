// Entry point: the card's modules in their original order. scripts/bundle.mjs concatenates them in this order into the
// single classic script the card ships as.
import "./in-place-redraw.js";
import "./card-picker.js";
import "./core.js";
import "./overviews.js";
import "./i18n/tables.js";
import "./i18n-helpers.js";
import "./energy.js";
import "./helpers.js";
import "./base-card.js";
import "./mini-cards.js";
import "./scene.js";
import "./common-styles.js";

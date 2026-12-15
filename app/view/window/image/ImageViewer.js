/**
 *  Edirom Online
 *  Copyright (C) 2014 The Edirom Project
 *  http://www.edirom.de
 *
 *  Edirom Online is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  Edirom Online is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General Public License for more details.
 *
 *  You should have received a copy of the GNU General Public License
 *  along with Edirom Online.  If not, see <http://www.gnu.org/licenses/>.
 */

// Annotation category -> host-supplied icon markup (see issue #271: the
// edirom-image-viewer component has no icon-system knowledge itself, it just
// inserts whichever zone.iconHtml this bridge decides to supply).
var ANNOTATION_ICON_MARKUP = {
    'annotation.category.beschreibung': '<edirom-icon name="description"></edirom-icon>',
    'annotation.category.rasurTektur': '<edirom-icon name="ink_eraser"></edirom-icon>'
};

// Symbol geometry for a badge's categories. Derived from whatever annotation CSS
// the page has loaded for the edition (see resources/js/annotation-symbols.js) -
// the edition's stylesheet filename is arbitrary, so nothing is tied to a
// specific file. The category's own `::before` glyph is read and measured, so
// centring works for any edition's categories without a hard-coded table.
function getAnnotationSymbol(categories) {
    if (!EdiromOnline.getAnnotationSymbol) return null;
    return EdiromOnline.getAnnotationSymbol('annotIcon ' + (categories || ''));
}

Ext.define('EdiromOnline.view.window.image.ImageViewer', {
  
    extend: 'Ext.panel.Panel',

    mixins: {
        observable: 'Ext.util.Observable'
    },

    layout: 'fit',

    border: 0,

    webComponent: null,

    imageWidth: 0,
    imageHeight: 0,

    imagePrefix: null,

    // Ordered list of pages currently loaded as an OpenSeadragon sequence.
    pages: null,
    // Page index requested before the viewer finished initializing.
    pendingPageIndex: null,

    shapes: null,
    partLabel: null,

    // Host-side cache of pushed layer overlays (layerId -> raw svg string) and
    // currently visible layer ids, mirrored onto the component's
    // layers-data/visible-layers attributes. See addSVGOverlay/removeSVGOverlay.
    _layersData: null,
    _visibleLayers: null,

    initComponent: function () {

        var me = this;

        me.imagePrefix = getPreference('image_prefix');

        me.addEvents('zoomChanged',
                    'imageChanged');

       var openseadragonEvents;

        if (me.partLabel != null) {
         openseadragonEvents = '<div id="' + me.id + '_openseadragonEvents" class="openseadragonEvents">' +
            '<div  id="' + me.id + '_' + me.partLabel + '" class="part">' +
              '<span class="partInner" id="' + me.id + '_' + me.partLabel + '_inner">' +
              me.partLabel + '</span>' +
            '</div>' +
         '</div>';
        }
        else {
          openseadragonEvents = '<div id="' + me.id + '_openseadragonEvents" class="openseadragonEvents"></div>';
         };

        // All configurable attributes are listed here with their default values
        // so the component is easy to test/tweak. The data-driven attributes
        // (tilesources, pagenumber, sequencemode, *-data) are also set at runtime
        // by this class; the values below are just the initial defaults.
        me.html = '<div id="' + me.id + '_openseadragon" style="background-color: black; top:0px; bottom: 0px; left: 0px; right: 0px; position:absolute;">' +
                  '<edirom-image-viewer id="' + me.id + '_wc' + '" ' +
                  'style="width:100%;height:100%;display:block;" ' +
                  'tilesources="[]" ' +
                  'pagenumber="1" ' +
                  'zoom="0.5" ' +
                  'rotation="0" ' +
                  'preserveviewport="false" ' +
                  'clicktozoom="false" ' +
                  'minzoomlevel="0.5" ' +
                  'maxzoomlevel="10" ' +
                  'shownavigationcontrol="false" ' +
                  'shownavigator="false" ' +
                  'showzoomcontrol="false" ' +
                  'showhomecontrol="false" ' +
                  'showfullpagecontrol="false" ' +
                  'showsequencecontrol="false" ' +
                  'zones-data="{}" ' +
                  'zone="" ' +
                  'visible-types="[]" ' +
                  'hidden-filters="[]" ' +
                  'layers-data="{}" ' +
                  'visible-layers="[]" ' +
                  'overlay-stylesheets="[]" ' +
                  'overlay-scope="" ' +
                  'view-mode="">' +
                  '</edirom-image-viewer>' +
                  '</div>' + openseadragonEvents;

        me.shapes = new Ext.util.MixedCollection();

        me.callParent();

        me.on('afterrender', me.initSurface, me, {single: true});
        me.on('resize', me.onResize, me);
    },

    initSurface: function() {
        var me = this;
        me.webComponent = document.getElementById(me.id + '_wc');

        // Tell the component which host stylesheets to clone into its shadow root
        // (annotation category glyph rules + the current edition's own CSS, read
        // from the 'additional_css_path' preference). The component itself has no
        // knowledge of file paths or the preference system - that lookup belongs
        // here, in the Edirom-specific bridge.
        var overlayStylesheets = ['resources/css/annotation-style.css'];
        var additionalCssPath = getPreference('additional_css_path', true);
        if (additionalCssPath && additionalCssPath.indexOf('/db/') !== -1) {
            overlayStylesheets.push(additionalCssPath.split('/db/')[1]);
        }
        me.webComponent.setAttribute('overlay-stylesheets', Ext.JSON.encode(overlayStylesheets));

        // The edition CSS cloned into the shadow root is usually scoped to the
        // light-DOM window wrapper (`.ediromWindow`). That ancestor does not
        // exist inside the shadow tree, so tell the component to reproduce the
        // scope inside it; otherwise selectors such as
        // `.ediromWindow .annotation .annotIcon` never match and editions lose
        // their annotation/measure customisations.
        me.webComponent.setAttribute('overlay-scope', 'ediromWindow');

        // Forward the web component's zoom events as ExtJS 'zoomChanged' events.
        me.webComponent.addEventListener('zoom', function(event) {
            me.fireEvent('zoomChanged', event.detail.zoom);
        });

        // Re-apply a pending rectangle once the image's tiles have been drawn.
        me.webComponent.addEventListener('image-ready', function() {
            // As soon as OSD exists, treat the first user pan/zoom gesture as
            // leaving the initial auto-fit, so later resizes keep that view
            // instead of snapping back home (see onResize).
            if (!me._osdInteractionHooked && me.webComponent.openSeaDragon) {
                me._osdInteractionHooked = true;
                var stopAutoFit = function() { me._autoFit = false; };
                me.webComponent.openSeaDragon.addHandler('canvas-drag', stopAutoFit);
                me.webComponent.openSeaDragon.addHandler('canvas-scroll', stopAutoFit);
                me.webComponent.openSeaDragon.addHandler('canvas-pinch', stopAutoFit);
            }

            // Apply an initial page requested before the viewer was ready
            // (e.g. a deep link to a page other than the first one).
            var hadPendingPage = false;
            if (me.pendingPageIndex != null) {
                var idx = me.pendingPageIndex;
                me.pendingPageIndex = null;
                if (idx > 0) {
                    me.webComponent.setAttribute('pagenumber', String(idx + 1));
                    hadPendingPage = true;
                }
            }

            if (me.rect && me.rect != null) {
                me.fitStoredRect();
            } else if (!hadPendingPage) {
                // Fit the page to the viewport (centred) once its first tiles
                // are ready. Stays in "auto-fit" mode (see onResize) so it keeps
                // re-centring while the window/layout settles, until the user
                // pans or zooms.
                me.fitInImage();
            }
        });

        // Forward the web component's native sequence page changes so the
        // ExtJS layer (page spinner, overlays) can stay in sync.
        me.webComponent.addEventListener('page-changed', function(event) {
            var pageNumber = event.detail.pageNumber; // 1-based
            var page = (me.pages && me.pages.length >= pageNumber) ? me.pages[pageNumber - 1] : null;
            if (page) {
                me.imageHeight = page.height;
                me.imageWidth = page.width;
                me.imgPath = page.path;
                me.imgId = page.id;
                me.fireEvent('imageChanged', me, page.path, page.id);
            }
        });

        // Zone overlays (annotations, measure labels, …) are rendered by the
        // component from the pushed zones-data attribute, including the tooltip
        // (the host preloads each zone's server-rendered tooltip HTML into its
        // zones-data entry). Host-specific interaction is run from the
        // component's zone events.
        me.webComponent.addEventListener('zone-click', function(event) {
            me.onZoneClick(event.detail);
        });

        // Hovering an annotation icon highlights that annotation's icons in
        // every zone it touches, and the zone containers holding them. Key the
        // highlight by the annotation id on each icon: a zone container is
        // shared by all annotations on that zone and can only carry one id.
        me.webComponent.addEventListener('zone-mouseenter', function(event) {
            me.highlightAnnotation(event.detail);
        });
        me.webComponent.addEventListener('zone-mouseleave', function(event) {
            me.deHighlightAnnotation(event.detail);
        });

        // The component owns the annotation filter; when it changes (including
        // when the hidden-filters attribute is set externally), forward the
        // hidden-token set so the host can keep its filter menu checkboxes in
        // sync.
        me.webComponent.addEventListener('filter-changed', function(event) {
            me.fireEvent('annotationFilterChanged', me, event.detail.hiddenFilters);
        });

        // Keep the host page list / spinner bounds in sync when the component's
        // tile sources change to a SMALLER set (e.g. a page was removed). The
        // initial setImages reports the same count the store already has, so this
        // is a no-op then; only a genuine shrink trims the trailing pages and
        // notifies the owning view.
        me.webComponent.addEventListener('total-pages-changed', function(event) {
            var total = (event.detail) ? event.detail.totalPages : null;
            if (!me.pages || typeof total !== 'number' || total < 0) return;
            if (total >= me.pages.length) return;
            me.pages = me.pages.slice(0, total);
            me.fireEvent('totalPagesChanged', me, total);
        });
    },

    clear: function() {
        var me = this;
        me.rect = null;
    },

    // Builds a tile source descriptor for a single image: a IIIF level2
    // descriptor by default, or (image_server=digilib) a plain digilib
    // descriptor that the web component resolves into real region-tiled
    // requests against the digilib Scaler API (see edirom-image-viewer.js
    // _resolveTileSource - there is no IIIF/DZI endpoint to rely on there).
    buildTileSource: function(path, width, height) {
        var me = this;

        // An already-absolute http(s) path points at some OTHER external image
        // server (e.g. an external IIIF host), never this edition's own digilib
        // Scaler - appending digilib's ?wx=/dw=/mo= query syntax to it breaks
        // that server (observed: infinite redirect loop against a Staatsbibliothek
        // IIIF endpoint). Only relative paths are resolved against the digilib
        // Scaler; absolute URLs always fall through to the IIIF branch below.
        if(getPreference('image_server') === 'digilib' && !path.startsWith("http")) {
            return {
                type: 'digilib',
                url: me.imagePrefix + path,
                width: Number(width),
                height: Number(height)
            };
        }

        var iiifPath = path;
        if(!path.startsWith("http")) {
            iiifPath = me.imagePrefix + path.replace(new RegExp('\/', 'g'), '!');
        }

        return {
            "@context": "http://iiif.io/api/image/2/context.json",
            "@id": iiifPath,
            "height": Number(height),
            "width": Number(width),
            "profile": [ "http://iiif.io/api/image/2/level2.json" ],
            "protocol": "http://iiif.io/api/image",
            "tiles": [{
                "scaleFactors": [ 1, 2, 4, 8, 16, 32 ],
                "width": 1024
            }]
        };
    },

    showImage: function(path, width, height, pageId) {
        var me = this;

        me.imageHeight = height;
        me.imageWidth = width;
        me.imgPath = path;
        me.imgId = pageId;

        // Loading a brand-new single image invalidates every overlay pushed for
        // the previous image. Single-image viewers (e.g. the measure-based
        // view's per-voice viewers) push their measures page-agnostically, so
        // without this reset the previous image's measure/annotation zones stay
        // in the zone maps and get re-rendered on top of the new image's own
        // overlays (duplicate measure numbers across image switches). The
        // sequence-based page view never calls showImage (it uses goToPageById
        // + removeShapes), so it is unaffected.
        me._measureZones = {};
        me._annotationZones = {};
        me._annotationFilterData = {};
        me._mdivZones = {};
        me.pushZonesData();

        me.webComponent.setAttribute('tilesources', JSON.stringify([me.buildTileSource(path, width, height)]));

        me.fireEvent('imageChanged', me, path, pageId);
    },

    // Loads an entire page set as an OpenSeadragon sequence so the component's
    // native pagination (goToPage / pagenumber) can switch pages without
    // reloading the whole viewer. `store` is the imageSet (Ext.data.Store).
    setImages: function(store) {
        var me = this;

        me.pages = [];
        var tileSources = [];

        store.each(function(rec) {
            me.pages.push({
                id: rec.get('id'),
                path: rec.get('path'),
                width: rec.get('width'),
                height: rec.get('height')
            });
            tileSources.push(me.buildTileSource(rec.get('path'), rec.get('width'), rec.get('height')));
        });

        if (!me.webComponent) return;

        me.webComponent.setAttribute('sequencemode', 'true');
        me.webComponent.setAttribute('tilesources', JSON.stringify(tileSources));
    },

    // Navigates the loaded sequence to the page with the given id by setting
    // the web component's 1-based `pagenumber` attribute. Returns true if the
    // page was found.
    goToPageById: function(id) {
        var me = this;

        if (!me.webComponent || !me.pages) return false;

        var index = -1;
        for (var i = 0; i < me.pages.length; i++) {
            if (me.pages[i].id === id) { index = i; break; }
        }
        if (index < 0) return false;

        me.rect = null;

        // getCurrentPage() returns 0 until OpenSeadragon is initialized; defer
        // the navigation to the first 'image-ready' event in that case.
        if (me.webComponent.getCurrentPage && me.webComponent.getCurrentPage() > 0) {
            me.webComponent.setAttribute('pagenumber', String(index + 1));
        } else {
            me.pendingPageIndex = index;
        }
        return true;
    },

    // Resolves a page id to its 1-based page number within the loaded sequence,
    // or NaN if the id is unknown.
    pageNumberById: function(id) {
        var me = this;
        if (!me.pages) return NaN;
        for (var i = 0; i < me.pages.length; i++) {
            if (me.pages[i].id === id) return i + 1;
        }
        return NaN;
    },

    // Pushes measures to the component as zone entries carrying `type:'measure'`.
    // Each shape adds a rendered number-label overlay, while a stable
    // 'measure:<key>' zone remains available for navigation. `shapeKey` keeps
    // fragments of one measure separate (containerClass 'measure' + innerClass
    // 'measureInner'/'measureInnerEmpty', matching the existing facsimile CSS).
    // Record fields: { key, shapeKey, pageId, ulx, uly, lrx, lry, name }. `pageId` is
    // resolved to a 1-based page number so the component only renders a
    // measure's overlay on its own page; when it can't be resolved (e.g.
    // single-image viewers like the measure-based view's HorizontalMeasureViewer,
    // which never loads a page sequence via setImages) the zone is pushed
    // page-agnostically instead, mirroring setAnnotationsData.
    setMeasuresData: function(measures) {
        var me = this;
        if (!me.webComponent) return;

        me._measureZones = me._measureZones || {};
        (measures || []).forEach(function(m) {
            var navigationKey = 'measure:' + m.key;
            var existingNavigationZone = me._measureZones[navigationKey];
            var page = me.pageNumberById(m.pageId);
            var pageVal = (typeof page === 'number' && !isNaN(page)) ? page : null;

            // Keep a stable zone for measure navigation, separate from the
            // per-shape overlays so split measures can retain every fragment.
            if (m.navigation || !existingNavigationZone) {
                me._measureZones[navigationKey] = {
                    type: 'measure-navigation',
                    page: pageVal,
                    ulx: m.ulx, uly: m.uly, lrx: m.lrx, lry: m.lry
                };
            }

            // A navigation-only push updates the navigation target without
            // replacing or adding a measure-number overlay.
            if (m.navigationOnly) return;

            var shapeKey = 'measure-shape:' +
                String(m.shapeKey != null ? m.shapeKey : m.key);
            var existing = me._measureZones[shapeKey];
            var hasName = (m.name != null && String(m.name) !== '');
            var name = hasName ? String(m.name)
                : (existing && existing.label != null ? existing.label : '');
            me._measureZones[shapeKey] = {
                type: 'measure',
                page: pageVal,
                ulx: m.ulx, uly: m.uly, lrx: m.lrx, lry: m.lry,
                containerClass: 'measure',
                innerClass: (name === '' ? 'measureInnerEmpty' : 'measureInner'),
                label: name,
                group: shapeKey
            };
        });
        me.pushZonesData();
    },

    // Pushes movements (mdivs) to the component as zone entries carrying
    // `type:'mdiv'`. A movement only carries its first page (no rectangle), so
    // it is a navigation target only (never rendered as an overlay). Entries
    // are MERGED into the mdiv zone map (keyed 'mdiv:<key>').
    // Record fields: { key, pageId }.
    setMdivsData: function(mdivs) {
        var me = this;
        if (!me.webComponent) return;

        me._mdivZones = me._mdivZones || {};
        (mdivs || []).forEach(function(m) {
            me._mdivZones['mdiv:' + m.key] = { type: 'mdiv', page: me.pageNumberById(m.pageId) };
        });
        me.pushZonesData();
    },

    // Serialises the union of the measure, movement and annotation zone maps and
    // pushes it to the component's single `zones-data` attribute. Each sub-map is
    // rebuilt/merged on its own push so that re-pushing one type does not drop
    // the others. The component renders overlays for zones whose `type` is in
    // `visible-types` and navigates to any zone via the `zone` attribute.
    pushZonesData: function() {
        var me = this;
        if (!me.webComponent) return;
        var map = Ext.apply({}, me._measureZones || {});
        Ext.apply(map, me._mdivZones || {});
        Ext.apply(map, me._annotationZones || {});
        // Share a stack only for exactly the same image region and page.
        var measureGroups = Object.create(null);
        var regionKey = function(zone) {
            return JSON.stringify([
                zone.page == null ? null : Number(zone.page),
                Number(zone.ulx), Number(zone.uly), Number(zone.lrx), Number(zone.lry)
            ]);
        };
        Object.keys(me._measureZones || {}).forEach(function(key) {
            measureGroups[regionKey(map[key])] = map[key].group;
        });
        Object.keys(me._annotationZones || {}).forEach(function(key) {
            var group = measureGroups[regionKey(map[key])];
            if (group) map[key] = Ext.apply(Ext.apply({}, map[key]), { group: group });
        });
        me.webComponent.setAttribute('zones-data', JSON.stringify(map));
    },

    // Jumps to a measure by setting the semantic `zone` attribute to the
    // measure's namespaced zone key. A nonce is appended after a '|' separator
    // so that repeating the same measure still changes the attribute value and
    // re-fires the component's attributeChangedCallback; the component strips
    // the nonce.
    gotoMeasure: function(key) {
        var me = this;
        if (!me.webComponent) return;
        me._zoneNonce = (me._zoneNonce || 0) + 1;
        me.webComponent.setAttribute('zone', 'measure:' + String(key) + '|' + me._zoneNonce);
    },

    // Loads / jumps to a movement's first page by setting the `zone` attribute
    // to the movement's namespaced zone key. Uses the same nonce-suffix scheme
    // as gotoMeasure.
    gotoMdiv: function(key) {
        var me = this;
        if (!me.webComponent) return;
        me._zoneNonce = (me._zoneNonce || 0) + 1;
        me.webComponent.setAttribute('zone', 'mdiv:' + String(key) + '|' + me._zoneNonce);
    },

    fitInImage: function() {

        var me = this;
        // Re-enter auto-fit: the page is now fitted/centred, so keep it that way
        // across container resizes until the user next pans or zooms.
        me._autoFit = true;
        // Make sure OSD knows its current container size before homing.
        me.syncViewerSize();
        // Drive the component declaratively: bump the 'triggerhome' attribute so
        // attributeChangedCallback fires even on repeated fits.
        if (me.webComponent) {
            me._homeNonce = (me._homeNonce || 0) + 1;
            me.webComponent.setAttribute('triggerhome', String(me._homeNonce));
        }
        me.redrawViewer();
    },

    setZoomAndCenter: function(z) {

        var me = this;
        // An explicit zoom (e.g. the zoom slider) leaves the initial auto-fit.
        me._autoFit = false;
        // Drive the zoom via the 'zoom' attribute. The slider stays in sync with
        // the actual viewport zoom (via the 'zoomChanged' event), so consecutive
        // values differ and attributeChangedCallback fires reliably.
        if (me.webComponent) me.webComponent.setAttribute('zoom', String(z));
    },

    getActualRect: function() {

        var me = this;
        if (!me.webComponent) return { x: 0, y: 0, width: 0, height: 0 };

        return me.webComponent.getImageViewportRect();
    },

    showRect: function(x, y, width, height, highlight, fitHeight, alignment) {

        var me = this;
        me.rect = {
            x: x,
            y: y,
            width: width,
            height: height,
            highlight: highlight,
            fitHeight: fitHeight,
            alignment: alignment || 'center'
        };

        me.fitStoredRect();
    },

    fitStoredRect: function() {

        var me = this;
        if(!me.webComponent || !me.rect) return;

        // The web component can finish loading its tiles while the ExtJS wrapper
        // is still hidden or not rendered yet (e.g. a measure-based viewer that
        // has just been created). In that state `me.el` is undefined, so calling
        // getWidth()/getHeight() below would throw "Cannot read properties of
        // undefined (reading 'getWidth')". Defer the fit until afterrender.
        if(!me.rendered || !me.el) {
            if(!me._fitAfterRender) {
                me._fitAfterRender = true;
                me.on('afterrender', function() {
                    me._fitAfterRender = false;
                    me.fitStoredRect();
                }, me, {single: true});
            }
            return;
        }

        // Ensure OSD's viewport matches the current container size (its autoResize
        // does not fire in this embedding) before fitting the stored rectangle.
        me.syncViewerSize();

        var r = me.rect;
        var x = r.x;
        var width = r.width;

        // fitHeight maps the zone height to the full container height. Expand
        // the fitted rectangle horizontally to the component's aspect ratio and
        // align it consistently across adjacent measure viewers.
        if(r.fitHeight) {
            var contW = me.getWidth();
            var contH = me.getHeight();
            if(contW > 0 && contH > 0) {
                // Never go narrower than the actual content width: when the
                // container is proportionally taller/narrower than the zone
                // (common with many measures per row, e.g. a high measure
                // count), this ratio comes out smaller than r.width. Using it
                // as-is would crop away real measures (the alignment offset
                // below then anchors on the wrong edge, hiding e.g. the first
                // measure of a right-aligned group). Only ever EXPAND the
                // rect to fill the container aspect, never shrink it.
                width = Math.max(r.width, r.height * (contW / contH));
                if(r.alignment === 'left') {
                    x = r.x;
                } else if(r.alignment === 'right') {
                    x = r.x + r.width - width;
                } else {
                    x = r.x + r.width / 2 - width / 2;
                }
            }
        }

        // Drive the component declaratively via the 'fitrect' attribute. A
        // monotonic nonce ensures repeated fits and resize re-fits are applied.
        me._fitNonce = (me._fitNonce || 0) + 1;
        me.webComponent.setAttribute('fitrect',
            [x, r.y, width, r.height, me._fitNonce].join(','));
        me.redrawViewer();
    },

    // Re-fit the stored zone after layout changes so measure-based viewers keep
    // the same displayed staff height when viewers are added or removed. For a
    // plain page view still at its initial auto-fit, re-fit+centre the page so a
    // container resize (layout settling on open, or a window resize) keeps it
    // centred; once the user has panned/zoomed, their view is left untouched.
    onResize: function() {
        var me = this;
        if (me.rect) {
            me.fitStoredRect();
        } else if (me._autoFit) {
            me.fitInImage();
        }
    },

    // OpenSeadragon's autoResize loop does not advance in this embedding, so it
    // never notices that its container element changed size; every fit/home then
    // uses the stale initial size and the image ends up off-centre / wrongly
    // zoomed. Push the element's real size into the viewport ourselves so the
    // following fit/home works against the current container. maintain=true keeps
    // the image placed sensibly; the caller re-fits/centres right after.
    syncViewerSize: function() {
        var me = this;
        if (!me.webComponent) return;

        var osd = me.webComponent.openSeaDragon;
        if (!osd || !osd.viewport) return;
        if (typeof OpenSeadragon === 'undefined' || !OpenSeadragon.Point) return;

        var el = osd.container || osd.element;
        if (!el) return;

        var r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;

        var cs = osd.viewport.getContainerSize();
        if (Math.abs(cs.x - r.width) < 2 && Math.abs(cs.y - r.height) < 2) return;

        osd.viewport.resize(new OpenSeadragon.Point(r.width, r.height), true);
    },

    // OSD's draw loop is idle in this embedding, so after a programmatic viewport
    // change (resize / home / fitBounds) the canvas is not repainted on its own;
    // wake it explicitly. world.update() marks the tiled image for redraw and
    // forceRedraw() schedules the paint.
    redrawViewer: function() {
        var me = this;
        if (!me.webComponent) return;

        var osd = me.webComponent.openSeaDragon;
        if (!osd) return;

        if (osd.world && typeof osd.world.update === 'function') osd.world.update();
        if (typeof osd.forceRedraw === 'function') osd.forceRedraw();
    },

    // Pushes a named SVG layer's raw markup + visibility to the component via
    // the layers-data/visible-layers attributes (component owns rendering and
    // the readiness-safe retry - see edirom-image-viewer.js _renderLayers).
    addSVGOverlay: function(overlayId, overlay, name, uri, fn) {

        var me = this;
        if (!me.webComponent) return;

        me._layersData = me._layersData || {};
        me._visibleLayers = me._visibleLayers || [];

        var hasSVG = false;
        overlay.each(function(overlay){
            var svg = overlay.get('svg');
            if (svg) {
                me._layersData[overlayId] = svg;
                hasSVG = true;
            }
        });

        if (!hasSVG) {
            me.removeSVGOverlay(overlayId);
            return;
        }

        if (Ext.Array.indexOf(me._visibleLayers, overlayId) === -1) {
            me._visibleLayers.push(overlayId);
        }

        me.webComponent.setAttribute('layers-data', Ext.JSON.encode(me._layersData));
        me.webComponent.setAttribute('visible-layers', Ext.JSON.encode(me._visibleLayers));
    },

    removeSVGOverlay: function(overlayId) {
        var me = this;
        if (!me.webComponent) return;

        me._layersData = me._layersData || {};
        delete me._layersData[overlayId];
        me._visibleLayers = me._visibleLayers || [];
        Ext.Array.remove(me._visibleLayers, overlayId);
        me.webComponent.setAttribute('layers-data', Ext.JSON.encode(me._layersData));
        me.webComponent.setAttribute('visible-layers', Ext.JSON.encode(me._visibleLayers));
    },

    removeShapes: function(groupName) {

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('view: OpenSeaDragonView: removeShapes');
            console.log(groupName);
        }

        var me = this;

        // Annotations and measures are rendered from zones-data now; "removing"
        // them means dropping their zone sub-map and re-pushing zones-data.
        if (groupName === 'annotations') {
            me._annotationZones = {};
            me._annotationFilterData = {};
            me.pushZonesData();
            return;
        }
        if (groupName === 'measures') {
            me._measureZones = {};
            me.pushZonesData();
            return;
        }

        //abort if me.shapes does not contain key
        if(!me.shapes.containsKey(groupName)) {
            if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                console.log('me.shapes does not contain key: ' + groupName);
            }
            return;
        }

        // create function for each shape
        var fn = function(shape) {

            var id;

            try {
                id = shape.get('id');
            }catch(e) {
                id = shape.id;
            }

            if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                console.log('me.id: ' + me.id);
                console.log('+shape.id: ' + me.id + '_' + id);
            }

            if (me.webComponent) me.webComponent.removeOverlay(me.id + '_' + id);
        };

        if(me.shapes.get(groupName).each)
            me.shapes.get(groupName).each(fn);
        else
            (me.shapes.get(groupName) || []).forEach(fn);

        me.shapes.add(groupName, []);
    },

    // Pushes the page's annotations to the component as zone entries carrying
    // `type:'annotation'` (unified push model, like setMeasuresData /
    // setMdivsData). Each annotation's plist yields one zone per image region;
    // all regions of one annotation share the annotation's data (categories,
    // priority, tooltip, click fn), and annotations on the same region share a
    // `group` so their badges stack. The component renders the overlay badges
    // AND their hover tooltip from zones-data; each zone carries its
    // server-rendered tooltip HTML (preloaded below), so the only host-specific
    // interaction left is the click action (zone-click event). `pageId`, when
    // given, is resolved to a 1-based page number so the component only renders
    // the annotations on the current page; without it the zones are rendered
    // page-agnostically (single-image viewers, e.g. measureBasedView).
    setAnnotationsData: function(annotations, pageId) {

        var me = this;
        if (!me.webComponent) return;

        var page = (pageId != null) ? me.pageNumberById(pageId) : NaN;
        var pageVal = (typeof page === 'number' && !isNaN(page)) ? page : null;

        me._annotationZones = {};
        me._annotationFilterData = {};

        // one entry per annotation: its uri (to preload the tooltip) and the
        // zone keys built for its regions (so the tooltip can be written to all).
        var annoRecs = [];

        if (annotations && typeof annotations.each === 'function') {
            annotations.each(function(annotation) {

                var annoId = annotation.get('id');
                var title = annotation.get('title');
                var uri = annotation.get('uri');
                var categories = annotation.get('taxonomyClasses') || annotation.get('categories');
                var priority = annotation.get('priority');
                var fn = annotation.get('fn');
                var plist = Ext.Array.toArray(annotation.get('plist'));
                var symbol = getAnnotationSymbol(categories);

                var zoneKeys = [];
                Ext.Array.each(plist, function(shape) {
                    var rectId = shape.id;
                    var key = 'annotation:' + me.id + '_' + rectId + ':' + annoId;
                    var innerClass = ('annotIcon ' + (categories || '') + ' '
                        + (priority || '') + ' ' + (shape.type || ''))
                        .replace(/\s+/g, ' ').trim();
                    var iconHtml = '';
                    (categories || '').split(/\s+/).some(function(cat) {
                        if (ANNOTATION_ICON_MARKUP[cat]) {
                            iconHtml = ANNOTATION_ICON_MARKUP[cat];
                            return true;
                        }
                        return false;
                    });
                    me._annotationZones[key] = {
                        type: 'annotation',
                        page: pageVal,
                        ulx: shape.ulx, uly: shape.uly, lrx: shape.lrx, lry: shape.lry,
                        containerClass: 'annotation',
                        innerClass: innerClass,
                        iconHtml: iconHtml,
                        symbol: symbol,
                        group: 'annotation:' + me.id + '_' + rectId,
                        title: title,
                        tooltip: '',
                        fn: fn,
                        dataId: annoId,
                        // Keep categories and priorities separate so the component
                        // can apply OR within a taxonomy and AND across taxonomies.
                        filterGroups: me.getAnnotationFilterGroups(categories, priority)
                    };
                    me._annotationFilterData[key] = { categories: categories, priority: priority };
                    zoneKeys.push(key);
                });

                annoRecs.push({ uri: uri, categories: categories, zoneKeys: zoneKeys });
            });
        }

        // The badges are pushed as soon as their glyph fonts are ready, without
        // waiting for the tooltips. The symbols above may have been measured
        // before the fonts (e.g. Bravura) were loaded, which centres a fallback
        // glyph, so they are re-derived first. Tooltip HTML is fetched in parallel
        // and pushed in a second pass, because the component captures a zone's
        // tooltip when it renders the badge.
        var zonesAtStart = me._annotationZones;
        var pushedBadges = false;
        var tooltipsDone = false;

        var refreshSymbols = function() {
            annoRecs.forEach(function(rec) {
                var symbol = getAnnotationSymbol(rec.categories);
                rec.zoneKeys.forEach(function(k) {
                    if (zonesAtStart[k]) zonesAtStart[k].symbol = symbol;
                });
            });
        };
        var pushBadges = function() {
            if (pushedBadges || me._annotationZones !== zonesAtStart) return;
            pushedBadges = true;
            refreshSymbols();
            me.pushZonesData();
        };
        var finishTooltips = function() {
            if (tooltipsDone) return;
            tooltipsDone = true;
            if (pushedBadges && me._annotationZones === zonesAtStart) me.pushZonesData();
        };

        var classStrings = Ext.Array.unique(annoRecs.map(function(rec) {
            return 'annotIcon ' + (rec.categories || '');
        }));
        if (EdiromOnline.whenAnnotationFontsLoaded) {
            EdiromOnline.whenAnnotationFontsLoaded(classStrings).then(pushBadges);
            // a font that never settles must not keep the badges back
            setTimeout(pushBadges, 3000);
        } else {
            pushBadges();
        }

        var pending = annoRecs.length;
        if (pending === 0) { tooltipsDone = true; return; }

        annoRecs.forEach(function(rec) {
            window.doAJAXRequest('data/xql/getAnnotation.xql',
                'GET',
                {
                    uri: rec.uri,
                    target: 'tip',
                    edition: EdiromOnline.getApplication().activeEdition
                },
                function(response) {
                    rec.zoneKeys.forEach(function(k) {
                        if (zonesAtStart[k]) zonesAtStart[k].tooltip = response.responseText;
                    });
                    pending--;
                    if (pending === 0) finishTooltips();
                }
            );
        });

        // safety net in case some requests never call back
        setTimeout(finishTooltips, 8000);
    },

    // Shows or hides a whole zone TYPE (e.g. 'annotation', 'measure') via the
    // `visible-types` attribute, without discarding the pushed zones-data. The
    // component renders only the types currently in the set, so toggling is a
    // pure visibility switch (no re-fetch / re-push of the data).
    setTypeVisible: function(type, visible) {
        var me = this;
        if (!me.webComponent) return;
        me._visibleTypeSet = me._visibleTypeSet || {};
        if (visible) me._visibleTypeSet[type] = true;
        else delete me._visibleTypeSet[type];
        me.webComponent.setAttribute('visible-types', JSON.stringify(Object.keys(me._visibleTypeSet)));
    },

    getAnnotationFilterGroups: function(categories, priority) {
        var me = this;
        var tokenize = function(value) {
            var values = Array.isArray(value) ? value : [value];
            var tokens = [];
            values.forEach(function(entry) {
                String(entry || '').split(/\s+/).forEach(function(token) {
                    if (token && tokens.indexOf(token) === -1) tokens.push(token);
                });
            });
            return tokens;
        };
        var categoryTokens = tokenize(categories);
        var priorityTokens = tokenize(priority);
        var annotationTokens = categoryTokens.concat(priorityTokens);
        var taxonomyIds = me._annotationTaxonomyIds || {};
        var taxonomyNames = Object.keys(taxonomyIds);

        if (taxonomyNames.length > 0) {
            var groups = {};
            taxonomyNames.forEach(function(taxonomyId) {
                var ids = taxonomyIds[taxonomyId] || [];
                groups[taxonomyId] = annotationTokens.filter(function(token) {
                    return ids.some(function(id) { return String(id) === token; });
                });
            });
            return groups;
        }

        return {
            ediromCategory: categoryTokens,
            ediromPriority: priorityTokens
        };
    },

    // Pushes the active annotation filter to the component (push model) as a
    // generic `hidden-filters` set plus each taxonomy's complete class-id list.
    // This lets the component hide annotations only when all their classes in
    // a taxonomy are unchecked, while still combining different taxonomies.
    setAnnotationFilter: function(hiddenFilters, allTaxonomyIds) {
        var me = this;
        if (!me.webComponent) return;
        var nextTaxonomyIds = allTaxonomyIds || {};
        var taxonomyIdsChanged = JSON.stringify(me._annotationTaxonomyIds || {}) !==
            JSON.stringify(nextTaxonomyIds);
        me._annotationTaxonomyIds = nextTaxonomyIds;

        me.webComponent.setAttribute('hidden-filters', JSON.stringify(Ext.Array.toArray(hiddenFilters)));

        if (taxonomyIdsChanged && me._annotationZones) {
            Ext.Object.each(me._annotationFilterData || {}, function(zoneKey, filterData) {
                if (me._annotationZones[zoneKey]) {
                    me._annotationZones[zoneKey].filterGroups =
                        me.getAnnotationFilterGroups(filterData.categories, filterData.priority);
                }
            });
            me.pushZonesData();
        }
    },

    // Runs a zone's host click action (set up server-side as the zone's `fn`,
    // e.g. an annotation link), fired from the component's zone-click event.
    onZoneClick: function(detail) {
        if (detail && detail.fn) eval(detail.fn);
    },

    // Hovering an annotation badge highlights every badge of that annotation
    // (the annotation may span several zones) and the zone containers holding
    // them. Overlays live in the web component's shadow root, so a light-DOM
    // Ext.select() cannot see them. Badge identity comes from the badge's own
    // data-edirom-annot-id, not the container's: a container can be shared by
    // several annotations and only carries the id of the first one.
    highlightAnnotation: function(detail) {
        this.setAnnotationHighlight(detail, true);
    },

    deHighlightAnnotation: function(detail) {
        this.setAnnotationHighlight(detail, false);
    },

    setAnnotationHighlight: function(detail, highlighted) {
        var me = this;
        if (!detail || detail.type !== 'annotation' || detail.id == null) return;
        if (!me.webComponent || !me.webComponent.shadowRoot) return;

        var annotationId = String(detail.id);
        var elements = me.webComponent.shadowRoot.querySelectorAll('[data-edirom-annot-id]');

        for (var i = 0; i < elements.length; i++) {
            var badge = elements[i];
            if (badge.getAttribute('data-edirom-annot-id') !== annotationId) continue;
            if (!badge.classList.contains('annotIcon')) continue;

            badge.classList.toggle('combinedHighlight', highlighted);

            // The box-shadow highlight belongs to the overlay container
            // (`.annotation`), as it did before overlays moved into the shadow
            // DOM. Walk up to it from the badge.
            var container = badge.parentNode;
            while (container && container !== me.webComponent.shadowRoot) {
                if (container.classList && container.classList.contains('annotation')) break;
                container = container.parentNode;
            }
            if (container && container !== me.webComponent.shadowRoot) {
                container.classList.toggle('highlighted', highlighted);
                container.classList.toggle('combinedHighlight', highlighted);
            }
        }
    },

    getShapes: function(groupName) {

        var me = this;
        var shapes = me.shapes.get(groupName);
        return (shapes == null || typeof shapes === 'undefined'?[]:shapes);
    },

    getShapeElem: function(shapeId) {

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('view: OpenSeaDragonView: getShapeElem: ' + shapeId);
        }
        var me = this;
        // OpenSeaDragon renders overlays inside the web component's shadow DOM,
        // so they cannot be found via me.el (which searches the main document).
        return me.getElemByRawId(me.id + '_' + shapeId);
    },

    getElemByRawId: function(rawId) {

        var me = this;
        if(!me.webComponent || !me.webComponent.shadowRoot)
            return null;
        var dom = me.webComponent.shadowRoot.getElementById(rawId);
        return dom ? Ext.get(dom) : null;
    },

    listenForShapeLink: function(e, dom, args) {

        var me = this;

        if(e.button != 0) return;

        args.elem.on('mouseup', me.openShapeLink, me, {
            single: true,
            stopEvent : true,
            fn: args.fn
        });
    },

    openShapeLink: function(e, dom, args) {
        eval(args.fn);
    }
});
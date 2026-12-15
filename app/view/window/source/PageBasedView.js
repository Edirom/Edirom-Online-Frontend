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
 *
 */
Ext.define('EdiromOnline.view.window.source.PageBasedView', {
    extend: 'EdiromOnline.view.window.View',

    requires: [
        'EdiromOnline.view.window.image.ImageViewer',
        'EdiromOnline.view.window.util.PageSpinner'
    ],

    alias : 'widget.pageBasedView',

    layout: 'fit',

    border: 0,

    imageSet: null,
    imageToShow: null,

    cls: 'pageBasedView',

    initComponent: function () {

        var me = this;

        me.addEvents('overlayVisibilityChange');
        me.owner.on('overlayVisiblityChange', me.onOverlayVisibilityChange, me);

        // Always use the OSD web component; digilib renders through its
        // buildTileSource digilib branch (see ImageViewer.js). Also wires
        // zoomChanged/imageChanged plus the three optional handlers below
        // (present on this view, so ImageViewerHost.initImageViewer wires them).
        EdiromOnline.view.window.image.ImageViewerHost.initImageViewer(me);

        this.items = [
            me.imageViewer
        ];

        me.callParent();
    },

    // Trims the image set to match the component's reduced tile-source count so
    // the page spinner total and next/prev bounds stay correct. Only shrinks
    // (never adds, since the removed pages have no image data).
    onViewerTotalPagesChanged: function(viewer, total) {
        var me = this;
        if(!me.imageSet || typeof total !== 'number') return;
        if(total >= me.imageSet.getCount()) return;

        var currentId = (me.pageSpinner && me.pageSpinner.combo) ? me.pageSpinner.combo.getValue() : null;

        var toRemove = [];
        for(var i = total; i < me.imageSet.getCount(); i++)
            toRemove.push(me.imageSet.getAt(i));
        me.imageSet.remove(toRemove);

        // If the page currently shown was removed, fall back to the new last page.
        if((currentId == null || me.imageSet.findExact('id', currentId) < 0) && me.imageSet.getCount() > 0)
            me.pageSpinner.setPage(me.imageSet.getAt(me.imageSet.getCount() - 1).get('id'));
    },

    // Relays a component-driven filter change up to the source view so its
    // annotation filter menu checkboxes mirror the hidden token set.
    onViewerAnnotationFilterChanged: function(viewer, hiddenFilters) {
        var me = this;
        if(me.owner && typeof me.owner.syncAnnotationFilterMenu === 'function')
            me.owner.syncAnnotationFilterMenu(hiddenFilters);
    },

    // Relays a component-driven annotation visibility change up to the source
    // view so its annotation toolbar toggle button mirrors the actual state.
    onViewerShowAnnotationsChanged: function(viewer, show) {
        var me = this;
        if(me.owner && typeof me.owner.syncAnnotationsButton === 'function')
            me.owner.syncAnnotationsButton(show);
    },

    // Keep the page spinner's number box in sync (via the shared helper), then
    // handle the PageBasedView-specific part: a component-initiated page
    // change (a measure jump via the 'zone' attribute, or native next/prev
    // navigation) does NOT run the host's setPage flow, so this page's
    // annotations/measures were never loaded and would render empty. Detect it
    // by comparing to the known active page: if it differs, adopt the new page
    // and (re)load its overlays. Host-initiated setPage sets me.activePage
    // first, so this is a no-op there (no double load).
    onViewerImageChanged: function(viewer, path, id) {
        var me = this;
        EdiromOnline.view.window.image.ImageViewerHost.onViewerImageChanged(me, viewer, path, id);

        var currentId = (me.activePage && typeof me.activePage.get === 'function')
            ? me.activePage.get('id') : null;
        if(id != null && id !== currentId && me.imageSet) {
            var idx = me.imageSet.findExact('id', id);
            if(idx >= 0) {
                Object.keys(me.owner.overlaysVisible || {}).forEach(function(overlayId) {
                    me.imageViewer.removeSVGOverlay(overlayId);
                });
                me.activePage = me.imageSet.getAt(idx);
                me.loadPageOverlays();
            }
        }
    },

    annotationFilterChanged: function(hiddenFilters, visibleTaxonomies, allTaxonomyIds) {

        var me = this;

        // Component path: the web component owns annotation rendering, so push
        // the hidden tokens and taxonomy membership so it can preserve the
        // legacy OR-within / AND-across-taxonomies matching behavior.
        // Falls back to the legacy ExtJS taxonomy-based class toggling (driven by
        // visibleTaxonomies/allTaxonomyIds) for the non-OSD ImageViewer.
        if(typeof me.imageViewer.setAnnotationFilter === 'function') {
            me.imageViewer.setAnnotationFilter(hiddenFilters, allTaxonomyIds);
            return;
        }

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('View: PageBasedView: annotationFilterChanged');
            console.log('visibleTaxonomies');
            console.log(visibleTaxonomies);
        }

        var annotations = me.imageViewer.getShapes('annotations');

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('View: PageBasedView: annotationFilterChanged: annotations');
            console.log(annotations);
            console.log(me.imageViewer.shapes.get('annotations'));
        }

        // Callback applied to each annotation child div: shows or hides it based on the active taxonomy filters.
        // Bound to `me` so `this` refers to the view component inside the function body.
        var fn = Ext.bind(function(annotationId) {

            var annotDiv = Ext.get(annotationId);
            if(annotDiv == null || annotDiv.dom == null)
                return;
            var classList = annotDiv.dom.classList;
            var classes = Ext.Array.toArray(classList);
            // Strip structural/UI classes that are not taxonomy identifiers
            Ext.Array.remove(classes, 'measure');
            Ext.Array.remove(classes, 'annoIcon');

            if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                console.log('View: PageBasedView: annotationFilterChanged: annotations fn');
                console.log(annotationId);
                console.log(annotDiv);
                console.log(classList);
                console.log(classes);
            }

            // An annotation is visible only if it matches at least one selected id in every active taxonomy
            var visible = true;
            Ext.Object.each(visibleTaxonomies, function(taxonomyId, visibleIds) {
                var allIds = (allTaxonomyIds || {})[taxonomyId] || [];

                // If the annotation has no class from this taxonomy, skip this taxonomy's check
                var hasAnyFromTaxonomy = false;
                for (var i = 0; i < classes.length; i++) {
                    if (Ext.Array.contains(allIds, classes[i])) {
                        hasAnyFromTaxonomy = true;
                        break;
                    }
                }
                if (!hasAnyFromTaxonomy) return;

                // Check whether any of the annotation's classes belong to this taxonomy's visible set
                var matches = false;
                for (var i = 0; i < classes.length; i++) {
                    if (Ext.Array.contains(visibleIds, classes[i])) {
                        matches = true;
                        break;
                    }
                }
                if (!matches) visible = false;
            });

            if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                console.log(visible);
            }

            // Toggle visibility by adding/removing the 'hidden' CSS class
            if (visible)
                annotDiv.removeCls('hidden');
            else
                annotDiv.addCls('hidden');
        }, me);

        var annotationDivIds = [];

        // Collect the ids of all child shape elements for each annotation
        Ext.Array.each(annotations, function(annotation) {

            if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                console.log('annotation');
                console.log(annotation);
                console.log('me');
                console.log(me);
                console.log('me.owner.owner');
                console.log(me.owner.owner);
            }

            // Retrieve the SVG/HTML shape element rendered for this annotation
            var annotDiv = me.imageViewer.getShapeElem(annotation.id);
            if(annotDiv == null || annotDiv.dom == null)
                return;
            var children = Ext.Array.toArray(annotDiv.dom.childNodes);
            Ext.Array.push(annotationDivIds, Ext.Array.pluck(children, 'id'));
        });

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log(annotationDivIds);
        }

        // Apply the visibility filter function to every collected child div id
        Ext.Array.each(annotationDivIds, fn);
    },


    setImageSet: function(imageSet) {

        var me = this;
        me.imageSet = imageSet;

        me.pageSpinner.setStore(me.imageSet);

        // When the viewer supports native pagination (ImageViewer),
        // load the whole set as a sequence once so page changes only switch
        // the component's page number instead of reloading a single image.
        if(typeof me.imageViewer.setImages === 'function')
            me.imageViewer.setImages(me.imageSet);

        if(me.imageToShow != null) {
            me.pageSpinner.setPage(me.imageSet.getById(me.imageToShow));
            me.imageToShow = null;

        }else if(me.imageSet.getCount() > 0)
            me.pageSpinner.setPage(me.imageSet.getAt(0));

        me.owner.fireEvent('afterImagesLoaded', me.owner, imageSet);
    },

    setPage: function(combo, store) {

        var me = this;

        // Remove old stuff
        me.imageViewer.clear();

        var id = combo.getValue();
        var imgIndex = me.imageSet.findExact('id', id);
        me.activePage = me.imageSet.getAt(imgIndex);

        // Native sequence pagination (ImageViewer): the component keeps
        // all pages loaded, so switching does NOT reload/destroy overlays. Tear
        // down the current page's overlays explicitly before navigating; the
        // visibility events below re-apply them for the new page.
        if(typeof me.imageViewer.goToPageById === 'function') {

            me.imageViewer.removeShapes('measures');
            me.imageViewer.removeShapes('annotations');

            if(me.owner.overlaysVisible) {
                Object.keys(me.owner.overlaysVisible).forEach(function(overlayId) {
                    me.imageViewer.removeSVGOverlay(overlayId);
                });
            }

            me.imageViewer.goToPageById(id);

        }else {
            me.imageViewer.showImage(me.activePage.get('path'),
                me.activePage.get('width'), me.activePage.get('height'), id);
        }


        me.loadPageOverlays();

    },

    // Preloads the active page's overlays (annotations, measures) and re-applies
    // the SVG layer visibility. Always pushes the annotation/measure data so the
    // toolbar toggles are instant (no re-fetch); the component re-applies its
    // remembered per-type visibility. Shared by setPage (host-initiated page
    // change) and onViewerImageChanged (component-initiated page change, e.g. a
    // measure jump or native next/prev), so a page reached either way always
    // gets its overlays.
    loadPageOverlays: function() {
        var me = this;

        // check global and local visibility settings for annotations & measures
        var types = ['annotations', 'measures'];

        // for each type, check visibility and fire event if visible
        for(var i = 0; i < types.length; i++) {
            var type = types[i];
            var globalVisible = sessionStorage.getItem('edirom-'+type+'-visible-global') === 'true';
            var localVisible = sessionStorage.getItem('edirom-'+type+'-visible-' + me.owner.id) === 'true';
            var localBlocked = document.getElementById('icon_display-'+type+'-window_' + me.owner.id).hasAttribute('pressed') && !localVisible;

            var visible = localVisible || (globalVisible && !localBlocked);

            if(type === 'annotations') {
                // Always preload this page's annotations into the component; the
                // handler pushes the data once and then applies visibility, so
                // the toolbar button can show/hide instantly without a re-fetch.
                me.owner.fireEvent('loadAnnotations', me.owner, visible);
            } else if(type === 'measures') {
                // Same push model for measures: always preload the page's
                // measures so the toolbar button only toggles the 'measure'
                // zone type's visibility (no re-fetch).
                me.owner.fireEvent('loadMeasures', me.owner, visible);
            } else if(visible) {
                me.owner.fireEvent(type+'VisibilityChange', me.owner, true);
            }
        }

        var layers = Object.keys(me.owner.overlaysVisible);
        Ext.Array.each(layers, function(layer) {
			me.owner.fireEvent('overlayVisiblityChange', me.owner, layer, me.owner.overlaysVisible[layer]);
        });

    },

    showPage: function(pageId) {
        var me = this;

        if(me.imageSet == null) {
            me.imageToShow = pageId;
            return;
        }

        me.pageSpinner.setPage(me.imageSet.getById(pageId));
    },

    getActivePage: function() {
        return this.activePage;
    },

    createToolbarEntries: function() {

        var me = this;
        var imageViewerHost = EdiromOnline.view.window.image.ImageViewerHost;

        imageViewerHost.createPageSpinner(me, 100);
        imageViewerHost.createZoomSlider(me, 100);

        // if image server supports zooming, return zoom slider and page spinner
        if(me.zoomSlider){
            return [me.pageSpinner, me.zoomSlider];
        }
        // otherwise return only page spinner
        else{
        	return [me.pageSpinner];
        }
    },

    hideToolbarEntries: function() {
        EdiromOnline.view.window.image.ImageViewerHost.hideToolbarEntries(this);
    },

    showToolbarEntries: function() {
        EdiromOnline.view.window.image.ImageViewerHost.showToolbarEntries(this);
    },

    fitFacsimile: function() {
        EdiromOnline.view.window.image.ImageViewerHost.fitFacsimile(this);
    },

    showZone: function(zone) {
        var me = this;
        var x = Number(zone['ulx']);
        var y = Number(zone['uly']);
        var width = zone['lrx'] - zone['ulx'];
        var height = zone['lry'] - zone['uly'];

        me.imageViewer.showRect(x, y, width, height, true);
    },

    // Pushes a measure's region to the image component and jumps to it via the
    // semantic 'measure' attribute (Verovio-style push model). `m` carries
    // {pageId, ulx, uly, lrx, lry} as returned by getMeasurePage.xql.
    gotoMeasureInImage: function(measureKey, m) {
        var me = this;
        if (!me.imageViewer || typeof me.imageViewer.gotoMeasure !== 'function') return;
        me.imageViewer.setMeasuresData([{
            key: String(measureKey),
            navigation: true,
            navigationOnly: true,
            pageId: m.pageId,
            ulx: m.ulx, uly: m.uly, lrx: m.lrx, lry: m.lry
        }]);
        me.imageViewer.gotoMeasure(String(measureKey));
    },

    // Pushes a movement's first page to the image component and loads it via
    // the semantic 'mdiv' attribute. `pageId` is the movement's first page id
    // as returned by getMovementsFirstPage.xql.
    gotoMdivInImage: function(mdivKey, pageId) {
        var me = this;
        if (!me.imageViewer || typeof me.imageViewer.gotoMdiv !== 'function') return;
        me.imageViewer.setMdivsData([{ key: String(mdivKey), pageId: pageId }]);
        me.imageViewer.gotoMdiv(String(mdivKey));
    },

    // Pushes the page's annotations to the image component once (push model).
    // The pageId lets the component render only the current page's annotations.
    setAnnotationsData: function(annotations, pageId, visible) {
        var me = this;
        if(typeof me.imageViewer.setAnnotationsData === 'function') {
            me.imageViewer.setAnnotationsData(annotations, pageId);
        } else if(typeof me.imageViewer.addAnnotations === 'function') {
            // legacy digilib ImageViewer: renders directly from the data and has
            // no visibility memory of its own, so cache it for showAnnotations()
            // and only render now if annotations are currently supposed to be visible.
            me.pendingAnnotations = annotations;
            if(visible)
                me.imageViewer.addAnnotations(annotations);
        }
    },

    showAnnotations: function() {
        var me = this;
        if(typeof me.imageViewer.setTypeVisible === 'function')
            me.imageViewer.setTypeVisible('annotation', true);
        else if(typeof me.imageViewer.addAnnotations === 'function' && me.pendingAnnotations)
            me.imageViewer.addAnnotations(me.pendingAnnotations);
    },

    // Pushes the page's measures to the image component once (push model),
    // mirroring setAnnotationsData. `measures` is the store returned by
    // getMeasuresOnPage.xql; each record becomes a renderable zone entry
    // (type:'measure') carrying its number label. The toolbar button then only
    // toggles the 'measure' type's visibility (no re-fetch).
    setMeasuresData: function(measures, pageId, visible) {
        var me = this;

        if(typeof me.imageViewer.setMeasuresData !== 'function') {
            // legacy digilib ImageViewer renders measures directly from the store
            // and has no visibility memory of its own, so cache it for
            // showMeasures() and only render now if measures should be visible.
            me.pendingMeasures = measures;
            if(visible && typeof me.imageViewer.addMeasures === 'function')
                me.imageViewer.addMeasures(measures);
            return;
        }

        var list = [];
        if(measures && typeof measures.each === 'function') {
            measures.each(function(m) {
                list.push({
                    key: m.get('id'),
                    shapeKey: m.get('zoneId'),
                    pageId: pageId,
                    ulx: m.get('ulx'),
                    uly: m.get('uly'),
                    lrx: m.get('lrx'),
                    lry: m.get('lry'),
                    name: m.get('name')
                });
            });
        }
        me.imageViewer.setMeasuresData(list);
    },

    showMeasures: function() {
        var me = this;
        if(typeof me.imageViewer.setTypeVisible === 'function')
            me.imageViewer.setTypeVisible('measure', true);
        else if(typeof me.imageViewer.addMeasures === 'function' && me.pendingMeasures)
            me.imageViewer.addMeasures(me.pendingMeasures);
    },

    hideMeasures: function() {
        var me = this;
        if(typeof me.imageViewer.setTypeVisible === 'function')
            me.imageViewer.setTypeVisible('measure', false);
        else if(typeof me.imageViewer.removeShapes === 'function')
            me.imageViewer.removeShapes('measures');
    },

    onOverlayVisibilityChange: function(view, state) {
        var me = this;
        me.fireEvent('overlayVisiblityChange', me, me.owner.overlaysVisible, me.getActivePage().get('id'), me.owner.uri, me.owner);
    },

    hideAnnotations: function() {
        var me = this;
        if(typeof me.imageViewer.setTypeVisible === 'function')
            me.imageViewer.setTypeVisible('annotation', false);
        else if(typeof me.imageViewer.removeShapes === 'function')
            me.imageViewer.removeShapes('annotations');
    },

    // Bound as listeners by ImageViewerHost.initImageViewer/createZoomSlider,
    // so these two names must stay stable even though the logic lives there.
    updateZoom: function(zoom) {
        EdiromOnline.view.window.image.ImageViewerHost.updateZoom(this, zoom);
    },

    zoomChanged: function(slider) {
        EdiromOnline.view.window.image.ImageViewerHost.zoomChanged(this, slider);
    },

    getContentConfig: function() {
        var me = this;
        return {
            id: this.id,
            rect: me.imageViewer.getActualRect()
        };
    },

    setContentConfig: function(config) {
        var me = this;
        me.imageViewer.showRect(config.rect.x, config.rect.y, config.rect.width, config.rect.height, false);
    }
});

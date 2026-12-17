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
Ext.define('EdiromOnline.controller.window.source.MeasureBasedView', {

    extend: 'Ext.app.Controller',

    views: [
        'window.source.MeasureBasedView'
    ],

    models: [
        'MeasureShape'
    ],

    init: function() {
        this.control({
            'measureBasedView': {
                afterlayout: this.onMeasureBasedViewRendered,
                mdivSelected: this.onMdivSelected
            },
            
            'horizontalMeasureViewer': {
                showMeasure: this.onShowMeasure,
                measuresVisibilityChange: this.onMeasuresVisibilityChange,
                annotationsVisibilityChange: this.onAnnotationsVisibilityChange,
                overlayVisiblityChange: this.onOverlayVisiblityChange
            }
        });
    },

    onMeasureBasedViewRendered: function(view) {
        var me = this;

        if(view.initialized) return;
        view.initialized = true;

        window.doAJAXRequest('data/xql/getParts.xql',
            'GET', 
            {
                uri: view.owner.uri
            },
            Ext.bind(function(response){
                var data = response.responseText;

                var parts = Ext.create('Ext.data.Store', {
                    fields: ['id', 'label', 'selectedByDefault', 'selected'],
                    data: Ext.JSON.decode(data)
                });
				
                me.partsLoaded(parts, view);

                // count parts and disable voice filter if parts do not exist
                if(parts.getTotalCount() > 0){
                    var icon = document.getElementById('icon_voiceFilterDialog_'+view.id);
                    icon.removeAttribute('color');
                }
            }, me)
        );
    },

    onMdivSelected: function(mdiv, view) {
        var me = this;

        window.doAJAXRequest('data/xql/getMeasures.xql',
            'GET', 
            {
                uri: view.owner.uri,
                mdiv: mdiv
            },
            Ext.bind(function(response){
                var data = response.responseText;

                var measures = Ext.create('Ext.data.Store', {
                    fields: ['id', 'measures', 'name', 'mdivs'],
                    data: Ext.JSON.decode(data)
                });
                // Pass the movement this response belongs to along with the
                // store. Responses can arrive out of order, so the view must be
                // able to tell a stale response from the current one.
                me.measuresLoaded(measures, view, mdiv);
            }, this)
        );
    },

    measuresLoaded: function(measures, view, mdiv) {
        view.setMeasures(measures, mdiv);
    },
    
    partsLoaded: function(parts, view) {
        view.setParts(parts);
    },
    
    onShowMeasure: function(view, uri, measureId, count) {
        var me = this;

        window.doAJAXRequest('data/xql/getMeasurePage.xql',
            'GET', 
            {
                id: uri,
                measure: measureId,
                measureCount: count
            },
            Ext.bind(function(response){
                var data = response.responseText;
                this.showMeasure(view, uri, measureId, Ext.JSON.decode(data));
            }, me)
        );
    },
    
    showMeasure: function(view, uri, measureId, data) {
        view.showMeasure(data);
    },
    
    onMeasuresVisibilityChange: function(viewer, visible, pageId, uri, sourceView, args) {

        var me = this;

        // OSD web component: push model, mirrors PageBasedView.showMeasures/
        // hideMeasures - toggling visibility does not need a re-fetch once the
        // zone data for this page has already been pushed by measuresOnPageLoaded.
        if(typeof viewer.setTypeVisible === 'function') {
            if(sourceView.measuresVisible)
                me.fetchMeasures(uri, pageId, function(measures) {
                    me.measuresOnPageLoaded(measures, viewer, pageId);
                });
            else
                viewer.setTypeVisible('measure', false);
            return;
        }

        // Legacy digilib ImageViewer only: renders measures directly from the store.
        if(typeof viewer.addMeasures !== 'function') return;

        viewer.removeShapes('measures');
        if(sourceView.measuresVisible)
            me.fetchMeasures(uri, pageId, function(measures) {
                me.measuresOnPageLoaded(measures, viewer, pageId);
            });

    },
    
    fetchMeasures: function(uri, pageId, fn) {
        window.doAJAXRequest('data/xql/getMeasuresOnPage.xql',
            'GET', 
            {
                uri: uri,
                pageId: pageId
            },
            Ext.bind(function(response){
                var data = response.responseText;

                // Keyed by zoneId, not by the measure id: a measure broken across systems is
                // linked to several zones and therefore yields several shapes sharing one
                // measure id, of which the store would keep only the last.
                var measures = Ext.create('Ext.data.Store', {
                    model: 'EdiromOnline.model.MeasureShape',
                    data: Ext.JSON.decode(data)
                });

                if(typeof fn == 'function')
                    fn(measures);
            }, this)
        );
    },
    
    measuresOnPageLoaded: function(measures, viewer, pageId) {

        if(pageId != viewer.imgId) return;

        // OSD web component: push the page's measures as zone entries
        // (type:'measure'), then show that type. Mirrors
        // PageBasedView.setMeasuresData / showMeasures.
        if(typeof viewer.setMeasuresData === 'function') {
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
            viewer.setMeasuresData(list);
            viewer.setTypeVisible('measure', true);
            return;
        }

        // Legacy digilib ImageViewer only.
        if(typeof viewer.addMeasures === 'function')
            viewer.addMeasures(measures);
    },
    

    onAnnotationsVisibilityChange: function(viewer, visible, pageId, uri, sourceView, args) {
        var me = this;

        // remove all annotations first
        viewer.removeShapes('annotations');
        
        // fetch annotations if global or local visibility is on (both can't be because of the logic above)
        if(sourceView.annotationsVisible) {

            window.doAJAXRequest('data/xql/getAnnotationsOnPage.xql',
                'GET', 
                {
                    uri: uri,
                    pageId: pageId,
                    mode: 'taxonomies'
                },
                Ext.bind(function(response){
                    var me = this;
                    var data = response.responseText;

                    var annotations = Ext.create('Ext.data.Store', {
                        fields: ['id', 'title', 'text', 'uri', 'plist', 'svgList', 'priority', 'categories', 'taxonomyClasses', 'fn'],
                        data: Ext.JSON.decode(data)
                    });

                    me.annotationsLoaded(annotations, viewer, pageId, sourceView);
                }, this)
            );
        }
            
    },
    
    annotationsLoaded: function(annotations, viewer, pageId, sourceView) {

        if(pageId != viewer.imgId) return;

        viewer.setAnnotationsData(annotations);
        // The OSD web component only renders zone types listed in visible-types;
        // enable the annotation type so the pushed annotations are shown. (The
        // legacy digilib ImageViewer has no setTypeVisible and renders directly.)
        if(typeof viewer.setTypeVisible === 'function')
            viewer.setTypeVisible('annotation', true);
        sourceView.annotationFilterChanged();
    },
    
    onOverlayVisiblityChange: function(viewer, overlays, pageId, uri, sourceView, args) {
        var me = this;
        
        Ext.Array.each(Object.keys(overlays), function(overlayId) {
           
           if(overlays[overlayId]) {
               
               window.doAJAXRequest('data/xql/getOverlayOnPage.xql',
                   'GET', 
                   {
                       uri: uri,
 					  pageId: pageId,
 					  overlayId: overlayId
                   },
                   Ext.bind(function(response){
                     var data = response.responseText;
 					
					if (data.trim() == '') {
                        if(pageId == viewer.imgId)
                            viewer.removeSVGOverlay(overlayId);
                        return;
                    }
 					
 					var overlay = Ext.create('Ext.data.Store', {
                         fields: ['id', 'svg'],
                         data: Ext.JSON.decode(data)
                     });
 
 					
 					me.overlayLoaded(viewer, pageId, overlayId, overlay, sourceView);
                   }, this)
               );
           }else {
               viewer.removeSVGOverlay(overlayId);
           }
        });
    },
    
    overlayLoaded: function(viewer, pageId, overlayId, overlay, sourceView) {

        if(pageId != viewer.imgId) return;

        viewer.addSVGOverlay(overlayId, overlay);
    }
});

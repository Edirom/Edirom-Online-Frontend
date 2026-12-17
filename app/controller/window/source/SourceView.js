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
Ext.define('EdiromOnline.controller.window.source.SourceView', {

    extend: 'Ext.app.Controller',

    views: [
        'window.source.SourceView'
    ],

    models: [
        'MeasureShape'
    ],

    init: function() {
        this.control({
            'sourceView': {
                afterlayout: this.onSourceViewRendered,
                beforedestroy: this.onSourceViewDestroyed,
                single: true
            }
        });
    },

    onSourceViewRendered: function(view) {
        var me = this;

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('Controller: SourceView: onSourceViewRendered');
        }

        if(view.initialized) return;
        view.initialized = true;

        view.on('annotationsVisibilityChange', me.onAnnotationsVisibilityChange, me);
        view.on('loadAnnotations', me.onLoadAnnotations, me);
        view.on('measuresVisibilityChange', me.onMeasuresVisibilityChange, me);
        view.on('loadMeasures', me.onLoadMeasures, me);
        view.on('gotoMovement', me.onGotoMovement, me);
        view.on('gotoMeasureByName', me.onGotoMeasureByName, me);
        view.on('gotoMeasure', me.onGotoMeasure, me);
        view.on('gotoFirstMeasureOnPage', me.onGotoFirstMeasureOnPage, me);
        view.on('gotoZone', me.onGotoZone, me);

        ToolsController.addMeasuresVisibilityListener(view.id, Ext.bind(view.checkGlobalVisibility, view));
        view.checkGlobalVisibility('measures');

        ToolsController.addAnnotationsVisibilityListener(view.id, Ext.bind(view.checkGlobalVisibility, view));
        view.checkGlobalVisibility('annotations');

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('Controller: SourceView: onSourceViewRendered. getMovements');
        }
        window.doAJAXRequest('data/xql/getMovements.xql',
            'GET',
            {
                uri: view.uri
            },
            Ext.bind(function(response){
                var data = response.responseText;

                var movements = Ext.create('Ext.data.Store', {
                    fields: ['id', 'name', 'parts'],
                    data: Ext.JSON.decode(data)
                });

                me.movementsLoaded(movements, view);
            }, this)
        );

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('Controller: SourceView: onSourceViewRendered: getAnnotationInfos');
        }

        window.doAJAXRequest('data/xql/getAnnotationInfos.xql',
            'GET',
            {
                uri: view.uri,
                lang: getPreference('application_language'), //TODO lang
                mode: 'taxonomies'
            },
            Ext.bind(function(response){
                var me = this;
                var data = response.responseText;

                data = Ext.JSON.decode(data);

                if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                    console.log(data);
                }
                
                // if taxonomies array is empty but categories and priorities are
                // populated merge those to a taxonomies array
                var taxonomies = data['taxonomies'] || [];
                if (taxonomies.length === 0) {
                    var categories = data['categories'] || [];
                    var priorities = data['priorities'] || [];
                    if (categories.length > 0) {
                        taxonomies.push({
                            id: 'ediromCategory',
                            label: 'ediromCategory',
                            items: categories
                        });
                    }
                    if (priorities.length > 0) {
                        taxonomies.push({
                            id: 'ediromPriority',
                            label: 'ediromPriority',
                            items: priorities
                        });
                    }
                }

                // hand over returned taxonomies array
                me.annotInfosLoaded(taxonomies, view);
            }, this)
        );

        window.doAJAXRequest('data/xql/getOverlays.xql',
            'GET',
            {
                uri: view.uri
            },
            Ext.bind(function(response){
                var data = response.responseText;

                var overlays = Ext.create('Ext.data.Store', {
                    fields: ['id', 'name'],
                    data: Ext.JSON.decode(data)
                });

                me.overlaysLoaded(overlays, view);
            }, this)
        );
    },

    movementsLoaded: function(movements, view) {
        view.setMovements(movements);
    },

    annotInfosLoaded: function(taxonomies, view) {
        // delegate taxonomies array handling to the view
        view.setAnnotationFilter(taxonomies);
    },

    overlaysLoaded: function(overlays, view) {
        view.setOverlays(overlays);
    },

    onGotoMovement: function(view, movementId) {
        var me = this;

        window.doAJAXRequest('data/xql/getMovementsFirstPage.xql',
            'GET',
            {
                uri: view.uri,
                movementId: movementId
            },
            function(response){
                var data = response.responseText;
                me.gotoMovement(data.trim(), movementId, view);
            }
        );
    },

    gotoMovement: function(pageId, movementId, view) {
        if(pageId != '')
            // Drive the image component via its semantic 'mdiv' attribute
            // (push model): load the movement's first page.
            view.gotoMdivInImage(movementId, pageId);
    },

    // The toolbar button only toggles VISIBILITY on the component now; the
    // annotation data is preloaded once per page by onLoadAnnotations. So this
    // handler does NOT fetch anything — it just shows/hides the already-pushed
    // overlays via the component's show-annotations attribute.
    onAnnotationsVisibilityChange: function(view, visible) {
        var me = this;

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('controller: SourceView: onAnnotationsVisibilityChange: ' + visible);
        }

        if(visible)
            view.showAnnotations();
        else
            view.hideAnnotations();
    },

    // Preloads the current page's annotations into the component (push model).
    // Fired on every page load. It ONLY pushes the new page's data; it does
    // NOT force show/hide. The component remembers the last show/hide state
    // (this._showAnnotations) and re-applies it to every freshly rendered page,
    // so toggling the annotations button once persists across ALL pages/images
    // until the user toggles it again. (The `visible` arg is intentionally
    // ignored to avoid resetting the user's choice on every page change.)
    onLoadAnnotations: function(view, visible) {
        var me = this;

        // If there is no active page, there is nothing to load.
        if(typeof view.getActivePage() == 'undefined') return;

        var pageId = view.getActivePage().get('id');

        window.doAJAXRequest('data/xql/getAnnotationsOnPage.xql',
            'GET',
            {
                uri: view.uri,
                pageId: pageId,
                mode: 'taxonomies'
            },
            function(response){
                // Ignore stale responses after a further page change.
                if(typeof view.getActivePage() == 'undefined'
                    || pageId != view.getActivePage().get('id')) return;

                var data = response.responseText;

                var annotations = Ext.create('Ext.data.Store', {
                    fields: ['id', 'title', 'text', 'uri', 'plist', 'svgList', 'priority', 'categories', 'taxonomyClasses', 'fn'],
                    data: JSON.parse(data)
                });

                // Push the data only. The component re-applies its remembered
                // visibility (_showAnnotations) to the new page's overlays, so
                // the last show/hide choice carries over to every image.
                // `visible` is also passed through for the legacy (non-OSD)
                // ImageViewer, which has no such memory of its own and must be
                // told whether to render the overlays right away.
                view.setAnnotationsData(annotations, pageId, visible);
            }
        );
    },

    // Toolbar button toggles measure VISIBILITY only; the data is preloaded per
    // page by onLoadMeasures, so this just shows/hides the already-pushed
    // measure-number overlays via the component's 'measure' zone type.
    onMeasuresVisibilityChange: function(view, visible) {
        var me = this;

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('controller: SourceView: onMeasuresVisibilityChange: ' + visible);
        }

        if(visible)
            view.showMeasures();
        else
            view.hideMeasures();
    },

    // Preloads the current page's measures into the component (push model),
    // fired on every page load. Mirrors onLoadAnnotations: it only pushes the
    // new page's data; the component remembers the last show/hide state per
    // zone type and re-applies it to every freshly rendered page.
    onLoadMeasures: function(view, visible) {
        var me = this;

        // If there is no active page, there is nothing to load.
        if(typeof view.getActivePage() == 'undefined') return;

        var pageId = view.getActivePage().get('id');

        window.doAJAXRequest('data/xql/getMeasuresOnPage.xql',
            'GET',
            {
                uri: view.uri,
                pageId: pageId
            },
            function(response){
                // Ignore stale responses after a further page change.
                if(typeof view.getActivePage() == 'undefined'
                    || pageId != view.getActivePage().get('id')) return;

                var data = response.responseText;

                var measures = Ext.create('Ext.data.Store', {
                    fields: ['zoneId', 'ulx', 'uly', 'lrx', 'lry', 'id', 'name', 'type', 'rest'],
                    data: Ext.JSON.decode(data)
                });

                // `visible` lets the legacy (non-OSD) ImageViewer know whether
                // to render the overlays immediately (see onLoadAnnotations).
                view.setMeasuresData(measures, pageId, visible);
            }
        );
    },

	onGotoMeasureByName: function (view, measure, movementId) {
		var me = this;

		window.doAJAXRequest('data/xql/getMeasurePage.xql',
            'GET',
            {
                id: view.uri,
				measure: measure,
				movementId: movementId
            },
            Ext.bind(function(response){
                var data = response.responseText;
				// Use the measure-based view here: it shows all parts and all
				// zones/fragments of the measure (a measure may be split across
				// systems). A page-based jump can only show one rectangle in
				// one image.
				this.gotoMeasure(Ext.JSON.decode(data)[0], view);
            }, me)
        );
	},

	onGotoMeasure: function (view, measureId) {

		var me = this;

		window.doAJAXRequest('data/xql/getMeasure.xql',
            'GET',
            {
                id: view.uri,
				measureId: measureId
            },
            Ext.bind(function(response){
                var data = response.responseText;
				this.gotoMeasure(Ext.JSON.decode(data), view);
            }, me)
        );
	},

	// Shows the first measure of the given page in the measure based view; does
	// nothing if the page contains no measure.
	onGotoFirstMeasureOnPage: function (view, pageId) {

		window.doAJAXRequest('data/xql/getMeasuresOnPage.xql',
            'GET',
            {
                uri: view.uri,
				pageId: pageId
            },
            function(response){
                // Ignore the response if the user has moved on in the meantime.
                if(view.activeView !== 'measureBasedView' || view.measureBasedView.pageNavigated) return;

                var measures = Ext.JSON.decode(response.responseText);
                if(measures && measures.length)
                    view.gotoMeasure(measures[0].id);
            }
        );
	},

	gotoMeasure: function (result, view) {
		var me = this;

		var measureId = result.measureId;
		var movementId = result.movementId;
		var measureCount = result.measureCount;

		if (measureId != '' && movementId != '') {
			view.showMeasure(movementId, measureId, measureCount);
		}
	},

	onGotoZone: function (view, zoneId) {

		var me = this;

		window.doAJAXRequest('data/xql/getZone.xql',
            'GET',
            {
                uri: view.uri,
				zoneId: zoneId
            },
            Ext.bind(function(response){
                var data = response.responseText;
				this.gotoZone(Ext.JSON.decode(data), view);
            }, this)
        );
	},

	gotoZone: function (result, view) {
		var me = this;

		var zoneId = result.zoneId;
		var pageId = result.pageId;

		if (zoneId != '' && pageId != '') {

			if (view.imageSet == null) {
				view.on('afterImagesLoaded', Ext.bind(view.showZone, view,[result], false), view,[ {
					single: true
				}]);
				view.showPage(pageId);
			} else if (typeof view.getActivePage() == 'undefined' || view.getActivePage().get('id') != pageId) {
				view.showPage(pageId);
				view.showZone(result);
			} else {
				view.showZone(result);
			}
		}
	},

	onSourceViewDestroyed: function (view) {
		var me = this;

		ToolsController.removeMeasuresVisibilityListener(view.id);
		ToolsController.removeAnnotationsVisibilityListener(view.id);
	}
});

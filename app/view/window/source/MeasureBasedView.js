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
Ext.define('EdiromOnline.view.window.source.MeasureBasedView', {
    extend: 'EdiromOnline.view.window.View',

    requires: [
        'EdiromOnline.view.window.image.ImageViewer',
        'Ext.selection.CheckboxModel',
        'Ext.layout.container.Border'
    ],

    alias : 'widget.measureBasedView',

    layout: {
        type: 'vbox',
        align: 'stretch'
    },

    border: 0,

    cls: 'measureBasedView',

    measures: null,

    pendingMeasureId: null,
    pendingMeasureCount: null,
    // Movement the pending measure navigation belongs to. getMeasures.xql
    // responses can arrive out of order, so a pending target may only be
    // applied by the response for its own movement.
    pendingMovementId: null,

    initComponent: function () {

        var me = this;

        me.addEvents('mdivSelected');

        this.items = [
        ];

        me.viewers = new Ext.util.MixedCollection();

        this.callParent();
    },

    // false while the shown measure is not known to be on the page selected in
    // the page based view (see SourceView.syncViewsOnSwitch); reset to true as
    // soon as a measure is displayed.
    pageNavigated: true,

    getUri: function() {
        return this.owner.uri;
    },

    // Page id of the first visible measure viewer (the first part), or null if
    // no measure has been displayed yet.
    getCurrentPageId: function() {
        var me = this;
        var pageId = null;

        me.viewers.each(function(viewer) {
            if(!viewer.isHidden() && viewer.pageId) {
                pageId = viewer.pageId;
                return false;
            }
        });

        return pageId;
    },

    createToolbarEntries: function() {

        var me = this;

        // create movementComboBox
        me.mdivSelector = Ext.create('Ext.form.ComboBox', {
            store: Ext.create('Ext.data.Store', {
                    fields: ['id', 'name'],
                    data: [],
                    storeId: 'mdiv_store_' + me.id
                }),
            queryMode: 'local',
            displayField: 'name',
            valueField: 'id',
            editable: false,
            margin: '0 0 0 0',
            id: 'mdiv_combo_' + me.id,
            hidden: true,
            cls: 'movementCombo',
            disabled: false,
            disabledCls: 'x-disabled',
            listeners:{
                scope: me,
                'select': me.setMdiv
            }
        });

        me.measureSpinner = Ext.create('EdiromOnline.view.window.source.MeasureSpinner', {
            width: 100,
            cls: 'pageSpinner', //TODO adjust class to measureSpinner and add in SCSS
            owner: me,
            hidden: true
        });

        me.intervalSpinner = Ext.create('EdiromOnline.view.window.source.IntervalSpinner', {
            width: 60,
            value: 1,
            maxValue: 99,
            minValue: 1,
            hideLabel: true,
            hidden: true
        });

        me.intervalSpinner.on('change', me.measureSpinner.onIntervalChange, me.measureSpinner);

        // voice filter button

        // count exisiting parts and set icon color accordingly



        me.voiceFilter = Ext.create('Ext.button.Button', {
            html: '<edirom-icon id="icon_voiceFilterDialog_'+me.id+'" color="#888" role="button" name="eo_voice_filter" title="' + getLangString('view.window.source.SourceView_MeasureBasedView_selectVoices') + '"></edirom-icon>',
            baseCls: 'edirom-icon-button',
            handler: function() {
                me.showVoiceFilterDialog();
            },
            disabled: true,
            hidden: true
        });

        return [me.measureSpinner, me.mdivSelector, me.intervalSpinner, me.voiceFilter];
    },

    fitFacsimile: function() {
        var me = this;
        me.setMeasure(me.measureSpinner.combo, me.measureSpinner.combo.getStore());
    },

    hideToolbarEntries: function() {
        var me = this;
        me.mdivSelector.hide();
        me.measureSpinner.hide();
        me.intervalSpinner.hide();
        me.voiceFilter.hide();
    },

    showToolbarEntries: function() {
        var me = this;
        me.mdivSelector.show();
        me.measureSpinner.show();
        me.intervalSpinner.show();
        me.voiceFilter.show();
    },

    setMdiv: function(combo, records, eOpts) {
        var me = this;

        if(me.mdivSelected == combo.getValue()) return;

        me.mdivSelected = combo.getValue();
        me.fireEvent('mdivSelected', me.mdivSelected, me);
    },

    setMovements: function(movements) {
        var me = this;

        // set view movements to submitted movements
        me.movements = movements;

        // initialize variable data
        var data = [];

        // create a reduced array from me.movements in variable data without movements wrapper
        movements.data.each(function(elem) {
            data.push(elem.data);
        });

        console.log(me.mdivSelector);

        // push data variable to view's mdivSelector store
        me.mdivSelector.getStore().loadData(data);

        // ? set a value on mdivSelector
        if(me.owner.window.internalIdType != 'measure')
            me.mdivSelector.setValue(data[0]['id']);

        // check if data contains more than one item and save to variable as boolean
        var isDisabled = ((data.length <= 1) ? true : false);

        // set disabled state on views mdivSelector
        if (isDisabled) {
            me.mdivSelector.disable();
        }

    },

    // `mdiv` is the movement this measure store was requested for (passed
    // through by the controller). getMeasures.xql responses may arrive out of
    // order when the movement changes while a request is in flight, so only the
    // response for the currently selected movement may update the store.
    setMeasures: function(measures, mdiv) {
        var me = this;

        // Ignore a late response for a movement that is no longer selected.
        // Without this guard, e.g. the initial default movement's response can
        // arrive after a navigation-driven movement switch and overwrite the
        // requested measure with measure 1 of the wrong movement.
        if(typeof mdiv !== 'undefined' && mdiv !== null && me.mdivSelector.getValue() != mdiv)
            return;

        me.measures = measures;
        me.measureSpinner.setStore(me.measures);

/*        if(me.imageToShow != null) {
            me.pageSpinner.setPage(me.imageSet.getById(me.imageToShow));
            me.imageToShow = null;

        }else if(me.imageSet.getCount() > 0)
        */

        // Apply a pending navigation only when this is the response for the
        // movement it targets; otherwise leave the display untouched and wait
        // for the matching response.
        if (me.pendingMeasureId !== null) {
            if(me.pendingMovementId !== null && typeof mdiv !== 'undefined' &&
               mdiv !== null && me.pendingMovementId != mdiv)
                return;

            me.measureSpinner.setMeasure(me.pendingMeasureId, me.pendingMeasureCount);
            me.pendingMeasureId = null;
            me.pendingMeasureCount = null;
            me.pendingMovementId = null;
        } else if(me.measures && me.measures.getCount() > 0) {
            me.measureSpinner.setMeasure(me.measures.getAt(0));
        }
    },

    showMeasure: function(movementId, measureId, measureCount) {
        var me = this;

        // Store the pending measure info to be applied after measures are loaded.
        // Remember the target movement too, so a response for a different
        // movement cannot consume it.
        me.pendingMeasureId = measureId;
        me.pendingMeasureCount = measureCount;
        me.pendingMovementId = movementId;

        // Check if we're changing the mdiv/movement
        var mdivChanged = me.mdivSelector.getValue() != movementId;

        me.mdivSelector.setValue(movementId);
        me.setMdiv(me.mdivSelector);

        // Only try to set the measure immediately if the mdiv hasn't changed
        // If it changed, wait for setMeasures to be called (which handles loading new measures for the mdiv)
        if (!mdivChanged) {
            if(typeof me.measures === 'undefined' || me.measures === null) {
                Ext.defer(me.showMeasure, 300, me, [movementId, measureId, measureCount], false);
                return;
            }

            me.measureSpinner.setMeasure(measureId, measureCount);
            me.pendingMeasureId = null;
            me.pendingMeasureCount = null;
            me.pendingMovementId = null;
        }
    },

    /**
     * Resolves a measure reference to the spinner store record that represents it.
     *
     * The store is keyed by whatever getMeasures.xql emitted for the group: the real
     * measure @xml:id where a measure number occurs only once, and a virtual id of the
     * form 'measure_<mdivId>_<measureNumber>' where it occurs once per part. Incoming
     * references do not always arrive in that form, so three lookups are tried in turn:
     *
     *   1. the reference is the record's own id - the spinner itself, and links into a
     *      source where the measure number occurs only once;
     *   2. the reference is one part's real measure @xml:id held inside a grouped record.
     *      This is what "go to measure" produces (it reports the first part's measure) and
     *      what a concordance or annotation link into a source with parts points at;
     *   3. the reference is a virtual id whose trailing token is the measure number,
     *      matched against the store's 'name' field.
     *
     * @param store the measure store of the current mdiv
     * @param id the measure reference to resolve
     * @return the matching record, or null if the reference belongs to another source or mdiv
     */
    resolveMeasureRecord: function(store, id) {

        var record = store.getById(id);
        if(record !== null)
            return record;

        if(typeof id !== 'string')
            return null;

        var index = store.findBy(function(candidate) {
            var members = candidate.get('measures') || [];
            for(var i = 0; i < members.length; i++) {
                if(members[i]['id'] === id)
                    return true;
            }
            return false;
        });
        if(index !== -1)
            return store.getAt(index);

        if(id.indexOf('measure_') === 0) {
            index = store.findExact('name', id.substring(id.lastIndexOf('_') + 1));
            if(index !== -1)
                return store.getAt(index);
        }

        return null;
    },

    setMeasure: function(combo, store, measureCount) {

        var me = this;

        if(typeof store.getById !== 'function')
            store = combo.store;

        var id = combo.getValue();

        var measure = me.resolveMeasureRecord(store, id);

        // Nothing resolvable: keep the current display instead of blanking the view.
        if(measure === null){
            console.warn('MeasureBasedView.setMeasure: measure reference "' + id + '" could not be ' +
                'resolved to a measure in this source; keeping the current display.');
        	return;
        }

        // Sync the combo when the incoming reference was not the record's own id, so the
        // spinner shows the measure number instead of an unresolved reference.
        if(measure.get('id') !== id)
            combo.setValue(measure.get('id'));

        me.measures = measure;

        // Hide viewers only once a measure has been resolved, to avoid a blank window
        // when an internal/concordance link cannot be mapped to this source.
        me.viewers.each(function(v) {
            v.hide();
        });

        Ext.Array.each(me.measures.get('measures'), function(m) {

            var voice = m['voice'];
            var partLabel = m['partLabel'];

            if(voice == 'score' || me.parts.getById(voice.substr(1)).get('selected')) {

                var viewer = me.viewers.get(voice);

                if(typeof viewer == 'undefined') {
                    viewer = Ext.create('EdiromOnline.view.window.source.HorizontalMeasureViewer', {
                        owner: me,
                        partLabel: partLabel
                    });

                    me.viewers.add(voice, viewer);
                    me.add(viewer);
                }

                viewer.show();
            }
        });

        Ext.Array.each(me.measures.get('measures'), function(m) {

            var voice = m['voice'];

            if(voice == 'score' || me.parts.getById(voice.substr(1)).get('selected')) {
                var viewer = me.viewers.get(voice);

                viewer.setMeasure(m, measureCount);
            }
        });
    },

    reloadDisplay: function() {
        var me = this;

        var measureCount = me.intervalSpinner.getValue();
        me.measureSpinner.reloadMeasure(measureCount);
    },

    setParts: function(parts) {
        var me = this;

        me.parts = parts;
        if(me.parts.getTotalCount() > 0){
            me.voiceFilter.enable();
        }

        me.setMdiv(me.mdivSelector);
    },

    showVoiceFilterDialog: function() {

        var me = this;

        me.grid = Ext.create('Ext.grid.Panel', {
                border: false,
                flex: 1,
                selModel: Ext.create('Ext.selection.CheckboxModel'),
                columns: [{ text: 'Part', dataIndex: 'label', flex: 1 }],
                store: me.parts
        });

        me.partsDialog = Ext.create('Ext.window.Window', {
            title: 'Parts selection',
            height: 400,
            width: 300,
            layout: {
                type: 'vbox',
                align: 'stretch'
            },
            modal: true,
            cls: 'ediromWindow voiceSelection',
            items: [
                //
                me.grid,
                // buttons for ok/cancel
                {
                    xtype: 'panel',
                    border: false,
                    flex: 0,
                    height: 35,
                    padding: '5 5 5 5',
                    align: 'right',
                    items: [
                        {
                            xtype: 'button',
                            text: 'Cancel',
                            handler: function() {
                                me.partsDialog.close();
                            }
                        },
                        {
                            xtype: 'button',
                            text: 'Ok',
                            margin: '0 0 0 10',
                            listeners:{
                                scope: me,
                                click: me.onPartsSelectionChange
                            }
                        }
                    ]
                }
            ]
        });

        me.partsDialog.show();

        me.grid.getSelectionModel().deselectAll(true);

        me.parts.each(function(record) {
            if(record.get('selected'))
                me.grid.getSelectionModel().select(record, true, true);
        });
    },

    onPartsSelectionChange: function() {

        var me = this;

        var selected = me.grid.getSelectionModel().getSelection();
        me.parts.each(function(record) {
            record.set('selected', Ext.Array.contains(selected, record));
        });

        me.partsDialog.close();
        me.reloadDisplay();
    },

    getContentConfig: function() {
        var me = this;
        return {
            id: this.id
        };
    },

    setContentConfig: function(config) {
        var me = this;
        try {
            me.reloadDisplay();
        }catch(e) {}
    },

    annotationFilterChanged: function(hiddenFilters, visibleTaxonomies, allTaxonomyIds) {
        var me = this;

        // delegate annotationFilterChanged to individual viewers
        me.viewers.each(function(v) {
            v.annotationFilterChanged(hiddenFilters, visibleTaxonomies, allTaxonomyIds);
        });
    }
});

Ext.define('EdiromOnline.view.window.source.HorizontalMeasureViewer', {
    extend: 'Ext.panel.Panel',

    mixins: {
        observable: 'Ext.util.Observable'
    },

    alias : 'widget.horizontalMeasureViewer',

    layout: {
        type: 'hbox',
        align: 'stretch'
    },
    /*layout: 'fit',*/

    flex: 1,

    border: false,

    partLabel: '',

    style: {
        borderColor: 'black',
        borderStyle: 'solid',
        borderTop: 2,
        borderBottom: 2,
        borderLeft: 0,
        borderRight: 0
    },

    initComponent: function () {

        var me = this;

        me.addEvents('showMeasure',
            'measuresVisibilityChange',
            'annotationsVisibilityChange',
            'overlayVisibilityChange');

        // SourceView
        me.owner.owner.on('measuresVisibilityChange', me.onMeasuresVisibilityChange, me);
        me.owner.owner.on('annotationsVisibilityChange', me.onAnnotationsVisibilityChange, me);
        me.owner.owner.on('overlayVisiblityChange', me.onOverlayVisibilityChange, me);

        // Always use the OSD web component; digilib renders through its
        // buildTileSource digilib branch (see ImageViewer.js).
        var viewer = Ext.create('EdiromOnline.view.window.image.ImageViewer', {flex: 1, width: '100%', partLabel: me.partLabel});

        viewer.on('imageChanged', me.onViewerImageChange, me);

        me.imageViewers = [viewer];

        me.items = [
            me.imageViewers[0]
        ];

        me.callParent();
    },

    onMeasuresVisibilityChange: function(view, state) {
        var me = this;

        Ext.Array.each(me.imageViewers, function(viewer) {
            if(viewer.isVisible()) {
                me.fireEvent('measuresVisibilityChange', viewer, state, viewer.imgId, me.owner.owner.uri, me.owner.owner);
            }
        });
    },

    onAnnotationsVisibilityChange: function(view, state) {
        var me = this;

        Ext.Array.each(me.imageViewers, function(viewer) {
            if(viewer.isVisible()) {
                me.fireEvent('annotationsVisibilityChange', viewer, state, viewer.imgId, me.owner.owner.uri, me.owner.owner);
            }
        });
    },

    onOverlayVisibilityChange: function(view, state) {
        var me = this;

        Ext.Array.each(me.imageViewers, function(viewer) {
            if(viewer.isVisible()) {
                me.fireEvent('overlayVisiblityChange', viewer, me.owner.owner.overlaysVisible, viewer.imgId, me.owner.owner.uri, me.owner.owner);
            }
        });
    },

    onViewerImageChange: function(viewer, path, pageId) {
        var me = this;
        Object.keys(me.owner.owner.overlaysVisible || {}).forEach(function(overlayId) {
            viewer.removeSVGOverlay(overlayId);
        });
        me.fireEvent('measuresVisibilityChange', viewer, me.owner.owner.measuresVisible, viewer.imgId, me.owner.owner.uri, me.owner.owner);
        me.fireEvent('annotationsVisibilityChange', viewer, me.owner.owner.annotationsVisible, viewer.imgId, me.owner.owner.uri, me.owner.owner);
        me.fireEvent('overlayVisiblityChange', viewer, me.owner.owner.overlaysVisible, viewer.imgId, me.owner.owner.uri, me.owner.owner);
    },

    setMeasure: function(measure, measureCount) {
        var me = this;

        me.measure = measure;
        if(typeof measureCount != 'undefined' && typeof measureCount != 'object' ) me.owner.intervalSpinner.setValue(measureCount);

        me.fireEvent('showMeasure', me, me.owner.getUri(), me.measure['id'], me.owner.intervalSpinner.getValue());
    },

    showMeasure: function(data) {

        var me = this;

        me.pageId = (data && data.length) ? data[0]['pageId'] : null;
        me.owner.pageNavigated = true;

        Ext.Array.each(me.imageViewers, function(viewer) {
            viewer.hide();
        });

        var grouped = {};
        var groupKeys = [];
        var overallWidth = 0;
        var viewerCount = 0;
        var actPage = '';
        var actSystem = 0;
        var lastULX = 0;

        Ext.Array.each(data, function(d) {

            var pageId = d['pageId'];
            if(actPage != pageId) {
                viewerCount++;
                actPage = pageId;
                actSystem = 0;
                lastULX = 0;
            }

            var ulx = d['ulx'];
            if(lastULX > Number(ulx)) {
                viewerCount++;
                actSystem++;
            }

            lastULX = Number(ulx);

            var groupKey = pageId + '_' + actSystem;
            Ext.Array.include(groupKeys, groupKey);

            if(typeof grouped[groupKey] == 'undefined')
                grouped[groupKey] = {pageId: pageId, width: 0, measures: []};

            grouped[groupKey].measures.push(d);

            var width = Number(d['lrx']) - Number(d['ulx']);
            grouped[groupKey].width += width;
            overallWidth += width;

            if(typeof me.imageViewers[viewerCount - 1] == 'undefined') {


                // Always use the OSD web component; digilib renders through its
                // buildTileSource digilib branch (see ImageViewer.js).
                var viewer = Ext.create('EdiromOnline.view.window.image.ImageViewer', {height: '100%', flex:1});

                viewer.on('imageChanged', me.onViewerImageChange, me);

                me.imageViewers[viewerCount - 1] = viewer;
                me.add(me.imageViewers[viewerCount - 1]);
            }

            me.imageViewers[viewerCount - 1].show();
        });

        /*
         [{
            measureId:"bar-1211019",
            zoneId:"zone_bar-1211019",
             pageId:"facsimile-121101",
             path: "edition-74338555/work-1/source-12/00000007.jpg",
             width: "1308",
             height: "948",
             ulx: "1035",
             uly: "43",
             lrx: "1185",
             lry: "833"
         },{
            measureId:"bar-12120210",
            zoneId:"zone_bar-12120210",
            pageId:"facsimile-121102",
            path: "edition-74338555/work-1/source-12/00000008.jpg",
            width: "1307",
            height: "948",
            ulx: "139",
            uly: "51",
            lrx: "315",
            lry: "836"
         }]
         */

        for(var i = 0; i < viewerCount; i++) {

            var viewer = me.imageViewers[i];
            var group = grouped[groupKeys[i]];
            viewer.flex = group.width / overallWidth;
        }

        me.forceComponentLayout();

        var partHeight = 0;

        for(var i = 0; i < viewerCount; i++) {

            var viewer = me.imageViewers[i];
            var group = grouped[groupKeys[i]];

            if(group.measures[0]['path'] != viewer.imgPath) {
                viewer.clear();
                viewer.showImage(group.measures[0]['path'], group.measures[0]['width'], group.measures[0]['height'], group.measures[0]['pageId']);
            }

            var ulx = Number.MAX_VALUE;
            var uly = Number.MAX_VALUE;
            var lrx = Number.MIN_VALUE;
            var lry = Number.MIN_VALUE;

            Ext.Array.each(group.measures, function(d) {
                if(Number(d['ulx']) < ulx) ulx = Number(d['ulx']);
                if(Number(d['uly']) < uly) uly = Number(d['uly']);
                if(Number(d['lrx']) > lrx) lrx = Number(d['lrx']);
                if(Number(d['lry']) > lry) lry = Number(d['lry']);
            });

            var width = lrx - ulx;
            var height = lry - uly;

            // remember the tallest slice as this part's representative height
            if(height > partHeight) partHeight = height;

            // fitHeight=true so each part shows its full staff height at the common zoom.
            // Alignment depends on position in the row:
            //   single viewer  → center
            //   two viewers    → right (left viewer) / left (right viewer)
            //   three or more  → right (first) / left (last) / center (inner)
            var alignment;
            if(viewerCount <= 1) {
                alignment = 'center';
            } else if(i === 0) {
                alignment = 'right';
            } else if(i === viewerCount - 1) {
                alignment = 'left';
            } else {
                alignment = 'center';
            }
            viewer.showRect(ulx, uly, width, height, true, true, alignment);
        }

        // Split the vertical space between parts proportionally to each part's height. Because each
        // part is fit to its row height, rowHeight ∝ height makes the resulting zoom identical for
        // every part (the common zoom ≈ windowHeight / Σ partHeight), and every staff is shown in
        // full. The image viewers re-fit to the new row height via their onResize handler.
        if(partHeight > 0) {
            me.flex = partHeight;
            if(me.ownerCt) me.ownerCt.updateLayout();
        }
    },

    annotationFilterChanged: function(hiddenFilters, visibleTaxonomies, allTaxonomyIds) {
        var me = this;

        if(typeof(debug) !== 'undefined' && debug !== null && debug) {
            console.log('View: MeasureBasedView: annotationFilterChanged');
            console.log('visibleTaxonomies');
            console.log(visibleTaxonomies);
        }

        // MeasureBasedView renders each measure in its own viewer instance, so we must
        // apply the filter across all of them (contrast: PageBasedView has a single imageViewer).
        Ext.Array.each(me.imageViewers, function(viewer) {

            // Component path: push the generic hidden-token set to the web
            // component with the taxonomy membership needed to preserve the
            // legacy filter behavior. Fall back to the legacy ExtJS taxonomy-
            // based class toggling for the non-OSD ImageViewer.
            if(typeof viewer.setAnnotationFilter === 'function') {
                viewer.setAnnotationFilter(hiddenFilters, allTaxonomyIds);
                return;
            }

            var annotations = viewer.getShapes('annotations');
            var annotationDivIds = [];

            if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                console.log('View: MeasureBasedView: annotationFilterChanged: annotations');
                console.log(annotations);
            }

            // Callback applied to each annotation child div id: shows or hides it based on the active taxonomy filters.
            // Receives a child div id string (contrast: old version received the annotation object directly).
            // Bound to `me` so `this` refers to the view component inside the function body.
            var fn = Ext.bind(function(annotationId) {

                var annotDiv = Ext.get(annotationId);
                // Get the raw DOM class list and convert it to a plain array for Ext manipulation
                var classes = Ext.Array.toArray(annotDiv.dom.classList);
                // Strip structural/UI classes that are not taxonomy identifiers
                Ext.Array.remove(classes, 'measure');
                Ext.Array.remove(classes, 'annotIcon');

                if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                    console.log('View: MeasureBasedView: annotationFilterChanged: annotations fn');
                    console.log(annotationId);
                    console.log(annotDiv);
                    console.log(annotDiv.dom.classList);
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

            // Guard against viewers that have no annotations yet.
            // `getShapes` may return an Ext MixedCollection (has `.each`) or a plain array,
            // so we handle both cases.
            if (typeof annotations !== 'undefined') {
                // Collect IDs of inner annotIcon divs (which carry taxonomy classes) from each annotation's outer div
                var collectIds = function(annotation) {
                    var annotDiv = viewer.getShapeElem(annotation.id);
                    var children = Ext.Array.toArray(annotDiv.dom.childNodes);
                    Ext.Array.push(annotationDivIds, Ext.Array.pluck(children, 'id'));
                };

                if (annotations.each)
                    annotations.each(collectIds);
                else
                    Ext.Array.each(annotations, collectIds);
            }

            if(typeof(debug) !== 'undefined' && debug !== null && debug) {
                console.log(annotationDivIds);
            }

            // Apply the visibility filter function to every collected child div id
            Ext.Array.each(annotationDivIds, fn);
        });

    }
});

//TODO: mit EdiromOnline.view.window.source.PageSpinner zusammen legen
Ext.define('EdiromOnline.view.window.source.MeasureSpinner', {
    extend: 'Ext.container.Container',

    alias : 'widget.measureSpinner',

    layout: 'hbox',

    mdivSelected: -1,

    combo: null,

    initComponent: function () {

        var me = this;

        me.items = [
        ];
        me.callParent();

        if(me.owner.mdivSelected)
            me.mdivSelected = me.owner.mdivSelected;
    },

    next: function() {

        var me = this;
        me.combo.getStore().clearFilter(false);

        var oldIndex = me.combo.getStore().findExact('id', me.combo.getValue());
        if(oldIndex + 1 < me.combo.getStore().getCount())
            me.setMeasure(me.combo.getStore().getAt(oldIndex + 1).get('id'));
    },

    prev: function() {

        var me = this;
        me.combo.getStore().clearFilter(false);

        var oldIndex = me.combo.getStore().findExact('id', me.combo.getValue());
        if(oldIndex > 0)
            me.setMeasure(me.combo.getStore().getAt(oldIndex - 1).get('id'));
    },

    reloadMeasure: function(measureCount) {
        this.owner.setMeasure(this.combo, this.combo.store, measureCount);
    },

    setMeasure: function(id, measureCount) {
       if(this.combo !== null){
       	 this.combo.setValue(id);
       	 this.owner.setMeasure(this.combo, this.combo.store, measureCount);
       }

    },

    setStore: function(store) {
        var me = this;

        me.removeAll();

        // add prev/next buttons and combo box
        me.add([

            // previous button
            me.prevButton = Ext.create('Ext.button.Button', {
                html: '<edirom-icon role="button" name="eo_previous" title="' + getLangString('view.window.source.SourceView_MeasureBasedView_previousMeasure') + '"></edirom-icon>',
                baseCls: 'edirom-icon-button',
                listeners:{
                    scope: me,
                    click: me.prev
               },
            }),

            // combo box for measure number (same like page number in page based view, see PageSpinner.js)
            me.combo = Ext.create('Ext.form.ComboBox', {
                width: 45,
                hideTrigger: true,
                queryMode: 'local',
                store: store,
                displayField: 'name',
                valueField: 'id',
                cls: 'pageInputBox',
                autoSelect: true
            }),

            // next button
            me.nextButton = Ext.create('Ext.button.Button', {
                html: '<edirom-icon role="button" name="eo_next" title="' + getLangString('view.window.source.SourceView_MeasureBasedView_nextMeasure') + '"></edirom-icon>',
                baseCls: 'edirom-icon-button',
                listeners:{
                    scope: me,
                    click: me.next
               },
            })
        ]);

        this.combo.on('select', this.owner.setMeasure, this.owner);
    },

    onIntervalChange: function(field, newValue, oldValue, opts) {
        this.owner.setMeasure(this.combo, this.combo.store);
    }
});

Ext.define('EdiromOnline.view.window.source.IntervalSpinner', {
    extend: 'Ext.form.Spinner',

    step: 1,
    size: 4,

    onSpinUp: function() {
        var me = this;
        if (!me.readOnly) {
            var val = me.step;
            if(me.getValue() !== '') {
                val = parseInt(me.getValue());
            }

            if(val + me.step <= me.maxValue)
                me.setValue(val + me.step);
        }
    },

    onSpinDown: function() {
        var val, me = this;
        if (!me.readOnly) {
            if(me.getValue() !== '') {
                val = parseInt(me.getValue());
            }

            if(val - me.step >= me.minValue)
                me.setValue(val - me.step);
        }
    }
});

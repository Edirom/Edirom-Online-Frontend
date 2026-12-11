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
Ext.define('EdiromOnline.view.window.text.TextFacsimileSplitView', {
    extend: 'EdiromOnline.view.window.View',

    requires: [
        'EdiromOnline.view.window.util.PageSpinner'
    ],

    alias : 'widget.textFacsimileSplitView',

    layout: 'border',

    cls: 'textFacsimileSplitView',

    annotationsVisible: false,
    annotationsLoaded: false,
    annotationsVisibilitySetLocaly: false,

	image_server: null,

    initComponent: function () {

        var me = this;

        me.addEvents('annotationsVisibilityChange', 'afterImagesLoaded', 'afterImageChanged',
            'documentLoaded');

        me.image_server = getPreference('image_server');

    	// Always use the OSD web component; digilib renders through its
    	// buildTileSource digilib branch (see ImageViewer.js). Also wires
    	// zoomChanged/imageChanged (previously missing here, so the zoom slider
    	// below was never actually synced to/from the viewer).
        EdiromOnline.view.window.image.ImageViewerHost.initImageViewer(me);

        me.imageViewer.region = 'center';

        me.centerPanel = me.imageViewer;

        me.westPanel = Ext.create('Ext.panel.Panel', {
            layout: 'fit',
            region: 'west',
            border: 0,
            width: '50%',
            split: true,
            items: [
                {
                    html: '<div id="' + this.id + '_textCont" class="textViewContent"></div>'
                }
            ]
        });

        me.westPanel.on('resize', me.calculateSizes, me);

        me.bottomBar = new EdiromOnline.view.window.BottomBar({owner:me, region:'south'});

        me.items = [
            me.centerPanel,
            me.westPanel,
            me.bottomBar
        ];

        me.callParent();

        me.on('afterrender', me.createToolbarEntries, me, {single: true});
        me.window.on('loadInternalLink', me.loadInternalId, me);
    },

    createToolbarEntries: function() {

        var me = this;
        var imageViewerHost = EdiromOnline.view.window.image.ImageViewerHost;

        imageViewerHost.createZoomSlider(me, 140);
        if(me.zoomSlider)
        	me.bottomBar.add(me.zoomSlider);

        imageViewerHost.createPageSpinner(me, 121);
        me.bottomBar.add(me.pageSpinner);
    },

    // Bound as listeners by ImageViewerHost.initImageViewer/createZoomSlider,
    // so these names must stay stable even though the logic lives there.
    onViewerImageChanged: function(viewer, path, id) {
        EdiromOnline.view.window.image.ImageViewerHost.onViewerImageChanged(this, viewer, path, id);
    },

    updateZoom: function(zoom) {
        EdiromOnline.view.window.image.ImageViewerHost.updateZoom(this, zoom);
    },

    zoomChanged: function(slider) {
        EdiromOnline.view.window.image.ImageViewerHost.zoomChanged(this, slider);
    },

    checkGlobalVisibility: function(type) {

        // TODO: align with checkGlobalVisibility in SourceView.js

        var me = this;

        // If: measures visibility was set locally, do nothing
        if(me[type+'VisibilitySetLocaly']) return;

        // Otherwise: check local visibility state and decide on next visibility state
        // only if local state is null (case in which window does not override global) fire event with global visibility
        var localState = sessionStorage.getItem('edirom-'+type+'-visible-' + me.id);
        if(localState === null) {
            visible = sessionStorage.getItem('edirom-'+type+'-visible-global') === 'true';
            me[type+'Visible'] = visible;
            me.fireEvent(type+'VisibilityChange', me, visible);
        }

    },

    /*
    checkGlobalAnnotationsVisibility: function(visible) {

        var me = this;

        if(me.annotationsVisibilitySetLocaly) return;

        me.annotationsVisible = visible;
        if(typeof me.toggleAnnotationsVisibility != 'undefined')
            me.toggleAnnotationsVisibility.setChecked(visible, true);

        //TODO: Controller mit einbeziehen
        if(visible && me.annotationsLoaded)
            me.showAnnotations();
        else
            this.fireEvent('annotationsVisibilityChange', me, visible);

        // set pressed state of toggle button in taskbar
        if(visible){
            document.getElementById('icon_toggleAnnotations').setAttribute('pressed', '');
        } else {
            document.getElementById('icon_toggleAnnotations').removeAttribute('pressed');
        }
    },
    */

    toggleAnnotations: function(item, state) {
        var me = this;
        me.annotationsVisible = state;
        me.annotationsVisibilitySetLocaly = true;

        //TODO: Controller mit einbeziehen
        if(state && me.annotationsLoaded)
            me.showAnnotations();
        else
            this.fireEvent('annotationsVisibilityChange', me, state);
    },

    toggleNotesVisibility: function(button) {
        var notes = Ext.query('#' + this.id + '_textCont .note');
        Ext.Array.each(notes, function(name, index, notes){
            Ext.get(name).toggleCls('hidden')
        });
    },

    showAnnotations: function(annotations) {
        var me = this;

        if(me.annotationsLoaded) {
            var annos = Ext.query('#' + me.id + '_textCont span.annotation');
            Ext.Array.each(annos, function(anno) {
                Ext.get(anno).show();
            });

            return;
        }

        me.annotationsLoaded = true;

        var tpl = Ext.DomHelper.createTemplate('<span id="{0}" class="annotation {1} {2} {3}" data-edirom-annot-id="{3}"></span>');

        tpl.compile();

        annotations.each(function(annotation) {

            var annoId = annotation.get('id');
            var name = annotation.get('title');
            var uri = annotation.get('uri');
            var categories = annotation.get('taxonomyClasses') || annotation.get('categories');
            var priority = annotation.get('priority');
            var fn = annotation.get('fn');
            var plist = Ext.Array.toArray(annotation.get('plist'));

            Ext.Array.each(plist, function(p) {
                var targetId = p.id.substring(annoId.length + 2);
                var target = me.el.getById(me.id + '_' + targetId);

                var shape = tpl.append(target, [me.id + '_' + p.id, categories, priority, annotation.get('id')], true);

                shape.on('mouseenter', me.highlightShape, me, shape, true);
                shape.on('mouseleave', me.deHighlightShape, me, shape, true);
                shape.on('mousedown', me.listenForShapeLink, me, {
                    stopEvent : true,
                    elem: shape,
                    fn: fn
                });

                var tip = Ext.create('Ext.tip.ToolTip', {
                    target: me.id + '_' + p.id,
                    cls: 'annotationTip',
                    width: 500,
                    maxWidth: 500,
                    height: 300,
                    dismissDelay: 0,
                    anchor: 'left',
                    html: getLangString('Annotation_plus_Title', name)
                });

                tip.on('afterrender', function() {
                    window.doAJAXRequest('data/xql/getAnnotation.xql',
                        'GET',
                        {
                            uri: uri,
                            target: 'tip'
                        },
                        Ext.bind(function(response){
                            this.update(response.responseText);
                        }, this)
                    );
                }, tip);

            }, me);

        }, me);
    },

    highlightShape: function(event, owner, shape) {
        shape.addCls('highlighted');

        var annotId = shape.getAttribute('data-edirom-annot-id');
        Ext.select('div[data-edirom-annot-id=' + annotId + ']', this.el).addCls('combinedHighlight');
        Ext.select('span[data-edirom-annot-id=' + annotId + ']', this.el).addCls('combinedHighlight');
    },

    deHighlightShape: function(event, owner, shape) {
        shape.removeCls('highlighted');

        var annotId = shape.getAttribute('data-edirom-annot-id');
        Ext.select('div[data-edirom-annot-id=' + annotId + ']', this.el).removeCls('combinedHighlight');
        Ext.select('span[data-edirom-annot-id=' + annotId + ']', this.el).removeCls('combinedHighlight');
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
    },

    hideAnnotations: function() {
        var me = this;
        var annos = Ext.query('#' + me.id + '_textCont span.annotation');
        Ext.Array.each(annos, function(anno) {
            var a = Ext.get(anno);
            a.setVisibilityMode(Ext.Element.DISPLAY);
            a.hide();
        });
    },

    //TODO: in mixin verpacken, wenn möglich
    setAnnotationFilter: function(taxonomies) {
        var me = this;

        // abort if taxonomies array is empty
        if (!taxonomies || taxonomies.length === 0) return;

        // create toggle button for showing/hiding annotations in window
        me.toggleAnnotationsVisibility = Ext.create('Ext.menu.CheckItem', {
            id: me.id + '_showAnnotations',
            checked: me.annotationsVisible,
            text: getLangString('view.window.text.TextView_showAnnotations'),
            checkHandler: Ext.bind(me.toggleAnnotations, me, [], true)
        });

        // create annotMenu with window-spcific toggle for annotation visibility
        me.annotMenu = Ext.create('Ext.button.Button', {
            text: getLangString('view.window.text.TextView_annotMenu'),
            indent: false,
            menu: {
                items: [
                    me.toggleAnnotationsVisibility
                ]
            }
        });
        me.window.getTopbar().addViewSpecificItem(me.annotMenu, me.id);

        me.annotTaxonomyMenus = {};

        // iterate over taonomies
        Ext.Array.each(taxonomies, function(taxonomy) {

            // abort if taxonomy is empty
            if (!taxonomy.items || taxonomy.items.length === 0) return;

            // process taxonomy items
            var items = Ext.Array.map(taxonomy.items, function(item) {
                return {
                    text: item.name,
                    classId: item.id,
                    taxonomyId: taxonomy.id,
                    checked: true,
                    handler: Ext.bind(me.annotationFilterChanged, me)
                };
            });

            // create menu for taxonomy items
            var menu = Ext.create('Ext.menu.Menu', { items: items });

            // push taxonomy menu to taxonomy menus array
            me.annotTaxonomyMenus[taxonomy.id] = menu;

            // add entry for taxonomy to annotMenu
            var taxonomyLabel = taxonomy.label !== taxonomy.id ? taxonomy.label : getLangString(taxonomy.id);
            if (taxonomy.id === 'ediromCategory') taxonomyLabel = 'Category';
            else if (taxonomy.id === 'ediromPriority') taxonomyLabel = 'Priority';

            me.annotMenu.menu.add({
                text: taxonomyLabel,
                menu: menu
            });
        });

        me.annotMenu.show();
    },

    annotationFilterChanged: function(item, event) {
        var me = this;

        if (!me.annotationsVisible) return;

        var visibleTaxonomies = {};
        var allTaxonomyIds = {};
        Ext.Object.each(me.annotTaxonomyMenus, function(taxonomyId, menu) {
            var visibleIds = [];
            var allIds = [];
            menu.items.each(function(menuItem) {
                allIds.push(menuItem.classId);
                if (menuItem.checked) visibleIds.push(menuItem.classId);
            });
            visibleTaxonomies[taxonomyId] = visibleIds;
            allTaxonomyIds[taxonomyId] = allIds;
        });

        var annotations = Ext.query('#' + this.id + '_textCont span.annotation');
        var fn = Ext.bind(function(annotation) {
            var className = annotation.className.replace('annotation', '').trim();
            var classes = className.split(' ');

            var visible = true;
            Ext.Object.each(visibleTaxonomies, function(taxonomyId, visibleIds) {
                var allIds = allTaxonomyIds[taxonomyId] || [];

                // Skip this taxonomy if the annotation has no class from it
                var hasAnyFromTaxonomy = false;
                for (var i = 0; i < classes.length; i++) {
                    if (Ext.Array.contains(allIds, classes[i])) {
                        hasAnyFromTaxonomy = true;
                        break;
                    }
                }
                if (!hasAnyFromTaxonomy) return;

                var matches = false;
                for (var i = 0; i < classes.length; i++) {
                    if (Ext.Array.contains(visibleIds, classes[i])) {
                        matches = true;
                        break;
                    }
                }
                if (!matches) visible = false;
            });

            Ext.get(annotation).setVisible(visible);
        }, me);

        if (annotations.each)
            annotations.each(fn);
        else
            Ext.Array.each(annotations, fn);
    },

    setContent: function(text) {
		var me = this;
		Ext.fly(me.id + '_textCont').update(text);
		this.fireEvent('documentLoaded', me);
    },

    setImageSet: function(imageSet) {
        var me = this;
        me.imageSet = imageSet;

        me.pageSpinner.setStore(me.imageSet);

        if(me.imageToShow != null) {
            me.pageSpinner.setPage(me.imageSet.getById(me.imageToShow));
            me.imageToShow = null;

        }else if(me.imageSet.getCount() > 0)
            me.pageSpinner.setPage(me.imageSet.getAt(0));

        me.fireEvent('afterImagesLoaded', me, imageSet);
    },

    setPage: function(combo, store) {

        var me = this;

        // Remove old stuff
        me.imageViewer.clear();

        var id = combo.getValue();
        var imgIndex = me.imageSet.findExact('id', id);
        me.activePage = me.imageSet.getAt(imgIndex);

        me.imageViewer.showImage(me.activePage.get('path'),
            me.activePage.get('width'), me.activePage.get('height'), id);

        me.fireEvent('afterImageChanged', me, null);
    },

    getActivePage: function() {
        var me = this;
        return (typeof me.activePage !== 'undefined' && me.activePage !== null?me.activePage.get('id'):null);
    },

	setChapters: function (chapters) {
        var me = this;

		if (chapters.getTotalCount() == 0) return;

		me.gotoMenu = Ext.create('Ext.button.Button', {
			text: getLangString('view.window.text.TextView_gotoMenu'),
			indent: false,
			cls: 'menuButton',
			menu: {
				items:[]
			}
		});
		me.window.getTopbar().addViewSpecificItem(me.gotoMenu, me.id);

		me.chapters = chapters;

		var chapterItems =[];
		chapters.each(function (chapter) {
			chapterItems.push({
				text: chapter.get('name'),
				handler: Ext.bind(me.gotoChapter, me, chapter.get('pageId'), true)
			});
		});

		me.gotoMenu.menu.add(chapterItems);
		me.gotoMenu.show();
	},

	gotoChapter: function (menuItem, event, pageId) {
		this.fireEvent('gotoChapter', this, pageId);
	},

	gotoPage: function (pageId) {
		var me = this;
		me.pageSpinner.setPage(me.imageSet.getById(pageId));
	},

	getWeightForInternalLink: function (uri, type, id) {
		var me = this;

		if (me.uri != uri)
		return 0;

		return 50;
	},

	loadInternalId: function (id, type) {
		var me = this;

		if(type == 'graphic' || type == 'surface') {
            me.window.requestForActiveView(me);
            me.gotoPage(id);
		}else {

    		var container = Ext.fly(me.id + '_textCont');
    		var elem = container.getById(me.id + '_' + id);
    		if (elem) {
    			me.window.requestForActiveView(me);
    			me.scrollToId(id);
        }
    	}
    },

    getContentConfig: function() {
        var me = this;
        return {
            id: this.id
        };
    },

    calculateSizes: function() {
        var me = this;

        try {
            me.westPanel.items.each(function(item) {
                item.setWidth(this.getWidth());
            }, me.westPanel);
        }catch(e) {
        }
    }
});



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

/**
 * Content view for displaying X3D files. Wraps X3dScene and integrates
 * into the Edirom window system as the 'x3dView' type. Opened automatically
 * when a link to an X3D document stored in eXist-db is followed.
 */
Ext.define('EdiromOnline.view.window.x3d.X3dView', {
    extend: 'EdiromOnline.view.window.View',

    requires: ['EdiromOnline.view.window.x3d.X3dScene'],

    alias: 'widget.x3dView',

    layout: 'border',

    border: 0,

    x3dScene: null,

    cls: 'x3dView',

    initComponent: function() {
        var me = this;

        me.x3dScene = Ext.create('EdiromOnline.view.window.x3d.X3dScene');
        me.x3dScene.on('sceneloaded', me.onSceneLoaded, me);

        me.viewerContainer = Ext.create('Ext.panel.Panel', {
            region: 'center',
            border: 0,
            layout: 'card',
            items: [me.x3dScene]
        });

        me.bottomBar = new EdiromOnline.view.window.BottomBar(
            { owner: this, region: 'south', enableOverflow: false }
        );

        me.items = [
            me.viewerContainer,
            me.bottomBar
        ];

        me.callParent();

        me.on('afterrender', me.createToolbarEntries, me, {single: true});
    },

    /*
     * Creates the bottom bar controls: view (fit / reset), viewpoints
     * (previous / menu / next) and animation (play / pause / rewind).
     * Viewpoint and animation controls start disabled and are refreshed
     * on every scene load (onSceneLoaded).
     */
    createToolbarEntries: function() {
        var me = this;

        // tooltip comes from the edirom-icon title attribute only (sibling
        // convention) — an additional Ext tooltip would show doubled
        var iconButton = function(iconName, title, handler) {
            return Ext.create('Ext.button.Button', {
                html: '<edirom-icon role="button" name="' + iconName + '" title="' + title + '"></edirom-icon>',
                baseCls: 'edirom-icon-button',
                handler: handler
            });
        };

        var withViewer = function(fn) {
            return function() {
                var viewer = me.x3dScene.getViewer();
                if (viewer) fn(viewer);
            };
        };

        me.viewAllButton = iconButton('fit_screen', 'Fit scene into view',
            withViewer(function(v) { v.viewAll(); }));
        me.resetViewButton = iconButton('eo_reset_view', 'Reset view',
            withViewer(function(v) { v.resetView(); }));

        // binding settles a render frame after the switch — refresh the combo
        // label in a quick burst instead of waiting for the 750ms poll
        var burstLabelUpdate = function() {
            Ext.Array.each([100, 300, 600], function(delay) {
                window.setTimeout(function() { me.updateViewpointLabel(); }, delay);
            });
        };
        me.prevViewpointButton = iconButton('eo_previous', 'Previous viewpoint',
            withViewer(function(v) { v.previousViewpoint(); burstLabelUpdate(); }));
        me.nextViewpointButton = iconButton('eo_next', 'Next viewpoint',
            withViewer(function(v) { v.nextViewpoint(); burstLabelUpdate(); }));
        // viewpoint selector: shows the active viewpoint, opens the list
        // (same pattern and styling as the page spinner's combo box)
        me.viewpointStore = Ext.create('Ext.data.Store', {
            fields: ['index', 'label'],
            data: []
        });
        me.viewpointCombo = Ext.create('Ext.form.ComboBox', {
            width: 110,
            hideTrigger: true,
            editable: false,
            queryMode: 'local',
            store: me.viewpointStore,
            displayField: 'label',
            valueField: 'index',
            cls: 'pageInputBox',
            emptyText: '—'
        });
        me.viewpointCombo.on('select', function(combo, records) {
            var record = Ext.isArray(records) ? records[0] : records;
            var v = me.x3dScene.getViewer();
            if (v && record) v.setViewpoint(record.get('index'));
        });

        me.playPauseButton = iconButton('play_arrow', 'Play animation',
            withViewer(function(v) {
                if (v.isPlaying()) {
                    v.pause();
                    me.setPlayPauseIcon(false);
                } else {
                    v.play();
                    me.setPlayPauseIcon(true);
                }
            }));
        me.resetAnimationButton = iconButton('replay', 'Rewind animation',
            withViewer(function(v) {
                v.resetAnimation();
                me.setPlayPauseIcon(false);
            }));
        me.loopButton = Ext.create('Ext.button.Button', {
            html: '<edirom-icon role="button" name="repeat" title="Loop animation"></edirom-icon>',
            baseCls: 'edirom-icon-button',
            enableToggle: true,
            toggleHandler: function(button, pressed) {
                var viewer = me.x3dScene.getViewer();
                if (viewer) viewer.setLoop(pressed);
                if (button.el) button.el.setStyle('opacity', pressed ? '1' : '0.6');
            }
        });

        // light state poll: flips the play/pause face back when a one-shot
        // animation ends on its own, and keeps the viewpoint label in sync
        // with prev/next navigation (binding settles a frame later)
        me.toolbarPoll = window.setInterval(function() {
            var viewer = me.x3dScene.getViewer();
            if (!viewer) return;
            if (me.playPauseShowsPause && !viewer.isPlaying()) me.setPlayPauseIcon(false);
            me.updateViewpointLabel();
        }, 750);
        me.on('beforedestroy', function() { window.clearInterval(me.toolbarPoll); });

        var separator = function() {
            return Ext.create('Ext.Component', {
                html: '<edirom-icon name="horizontal_rule" rotate="90"></edirom-icon>'
            });
        };

        me.bottomBar.add(me.viewAllButton);
        me.bottomBar.add(me.resetViewButton);
        me.bottomBar.add(separator());
        me.bottomBar.add(me.prevViewpointButton);
        me.bottomBar.add(me.viewpointCombo);
        me.bottomBar.add(me.nextViewpointButton);
        me.bottomBar.add(separator());
        me.bottomBar.add(me.playPauseButton);
        me.bottomBar.add(me.resetAnimationButton);
        me.bottomBar.add(me.loopButton);

        // navigation help: click/tap opens the gesture list (hover-only would
        // be invisible on touch devices — the audience that needs it most)
        me.helpButton = Ext.create('Ext.button.Button', {
            html: '<edirom-icon role="button" name="eo_help" title="Navigation help"></edirom-icon>',
            baseCls: 'edirom-icon-button',
            handler: function() { me.toggleHelpTip(); }
        });
        me.bottomBar.add({xtype: 'tbfill'});
        me.bottomBar.add(me.helpButton);

        me.updateToolbarState();
    },

    /*
     * Shows/hides the navigation help as a small floating tip above the help
     * button. Stays open until the button is clicked again or a click lands
     * elsewhere, so the gestures can be read while trying them.
     */
    toggleHelpTip: function() {
        var me = this;

        if (!me.helpTip) {
            me.helpTip = Ext.create('Ext.tip.ToolTip', {
                autoHide: false,
                width: 360, // wide enough that no line wraps
                html: 'Drag — tilt<br>' +
                      'Middle-drag or two-finger drag — pan<br>' +
                      'Scroll or pinch — zoom<br>' +
                      'Right-click — X_ITE menu'
            });
            // Ext's ToolTip hides itself on any outside mousedown — including
            // the one on our button, right before the click handler runs. So
            // "was just hidden" must count as a close-click, not an open.
            me.helpTipOpen = false;
            me.helpTipHiddenAt = 0;
            me.helpTip.on('show', function() { me.helpTipOpen = true; });
            me.helpTip.on('hide', function() {
                me.helpTipOpen = false;
                me.helpTipHiddenAt = Date.now();
            });
            me.on('beforedestroy', function() { me.helpTip.destroy(); });
        }

        if (me.helpTipOpen || Date.now() - me.helpTipHiddenAt < 400) {
            me.helpTip.hide();
        } else {
            // fixed spot within the window: right-aligned above the bottom
            // bar, fully inside the view (anchored to the button it could
            // leak below the window edge)
            me.helpTip.showBy(me.el, 'br-br', [-8, -40]);
        }
    },

    /*
     * Reloads the viewpoint combo's entries from the current scene.
     * Called on scene load.
     */
    refreshViewpointStore: function() {
        var me = this;
        if (!me.viewpointStore) return;

        var viewer = me.x3dScene.getViewer();
        var viewpoints = viewer ? viewer.getViewpoints() : [];

        me.viewpointStore.loadData(Ext.Array.map(viewpoints, function(vp) {
            return {
                index: vp.index,
                label: vp.description || vp.name || ('Viewpoint ' + (vp.index + 1))
            };
        }));
    },

    /*
     * Shows the active viewpoint in the combo. The binding settles one render
     * frame after a change, so this is also called from the toolbar poll to
     * catch prev/next navigation (and viewpoint changes from X_ITE itself).
     */
    updateViewpointLabel: function() {
        var me = this;
        if (!me.viewpointCombo) return;

        var viewer = me.x3dScene.getViewer();
        var viewpoints = viewer ? viewer.getViewpoints() : [];
        var active = null;
        Ext.Array.each(viewpoints, function(vp) {
            if (vp.bound) { active = vp; return false; }
        });

        if (active && me.viewpointCombo.getValue() !== active.index) {
            me.viewpointCombo.setValue(active.index);
        }
    },

    /*
     * Switches the combined play/pause button between its two faces.
     * @param {boolean} playing - true shows the pause face, false the play face
     */
    setPlayPauseIcon: function(playing) {
        var me = this;
        me.playPauseShowsPause = playing;
        if (!me.playPauseButton || !me.playPauseButton.el) return;
        var icon = me.playPauseButton.el.dom.querySelector('edirom-icon');
        if (!icon) return;
        icon.setAttribute('name', playing ? 'pause' : 'play_arrow');
        if (!me.playPauseButton.disabled) { // keep the "no animation" tooltip otherwise
            icon.setAttribute('title', playing ? 'Pause animation' : 'Play animation');
        }
    },

    /*
     * Refreshes viewpoint menu and button states for the loaded scene.
     * Fired via the X3dScene 'sceneloaded' relay of the component's load event.
     */
    onSceneLoaded: function() {
        var me = this;
        me.updateToolbarState();
    },

    /*
     * Enables/disables the viewpoint and animation controls depending on the
     * scene's content and rebuilds the viewpoint menu.
     */
    updateToolbarState: function() {
        var me = this;

        if (!me.playPauseButton) return; // toolbar not built yet

        var viewer = me.x3dScene.getViewer();
        var viewpoints = viewer ? viewer.getViewpoints() : [];
        var hasAnimation = viewer ? viewer.hasAnimation() : false;

        // the bare edirom-icon-button baseCls has no disabled styling — reflect
        // the state as opacity, and explain *why* a control is inactive
        // (tooltip = the edirom-icon title attribute, nothing else)
        var setEnabled = function(button, enabled, title, disabledTitle) {
            button.setDisabled(!enabled);
            if (button.el) {
                button.el.setStyle('opacity', enabled ? '1' : '0.35');
                var icon = button.el.dom.querySelector('edirom-icon');
                if (icon) icon.setAttribute('title', enabled ? title : disabledTitle);
            }
        };

        var multipleViewpoints = viewpoints.length > 1;
        var oneViewpointTip = 'Only one viewpoint in this scene';
        setEnabled(me.prevViewpointButton, multipleViewpoints, 'Previous viewpoint', oneViewpointTip);
        setEnabled(me.nextViewpointButton, multipleViewpoints, 'Next viewpoint', oneViewpointTip);
        me.viewpointCombo.setDisabled(viewpoints.length === 0); // form field styling shows this

        me.refreshViewpointStore();
        me.updateViewpointLabel();

        var noAnimationTip = 'No animation in this scene';
        setEnabled(me.playPauseButton, hasAnimation, 'Play animation', noAnimationTip);
        setEnabled(me.resetAnimationButton, hasAnimation, 'Rewind animation', noAnimationTip);
        setEnabled(me.loopButton, hasAnimation, 'Loop animation', noAnimationTip);

        // fresh scene: paused, loop back to the file's semantics
        me.setPlayPauseIcon(false);
        me.loopButton.toggle(false, true);
        if (me.loopButton.el && hasAnimation) me.loopButton.el.setStyle('opacity', '0.6');
    },

    /*
     * Initializes the viewer with the given X3D document URI.
     * Delegates to X3dScene.
     * @param {string} uri - The eXist-db URI of the X3D document (xmldb:exist://...)
     */
    setIFrameContent: function(uri) {
        var me = this;
        me.x3dScene.setIFrameContent(uri);
    },

    /*
     * Loads a new X3D scene into the viewer.
     * Delegates to X3dScene.
     * @param {string} uri - The eXist-db URI of the X3D document (xmldb:exist://...)
     */
    loadScene: function(uri) {
        var me = this;
        me.x3dScene.loadScene(uri);
    }
});

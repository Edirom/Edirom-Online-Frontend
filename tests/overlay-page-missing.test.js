'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const controllers = {};
let responseText = '';

global.Ext = {
    define(name, config) {
        controllers[name] = config;
    },
    Array: {
        each(items, callback) {
            items.forEach(callback);
        },
        indexOf(items, item) {
            return items.indexOf(item);
        },
        remove(items, item) {
            const index = items.indexOf(item);
            if (index !== -1) items.splice(index, 1);
        }
    },
    JSON: {
        decode: JSON.parse,
        encode: JSON.stringify
    },
    create(name, config) {
        const records = (config.data || []).map(data => ({
            get: field => data[field]
        }));
        return {
            each(callback) {
                records.forEach(callback);
            }
        };
    },
    bind(callback, scope) {
        return callback.bind(scope);
    }
};
global.EdiromOnline = {};
global.getPreference = () => null;
global.window = {
    doAJAXRequest(url, method, params, callback) {
        callback({ responseText });
    }
};

require('../app/controller/window/source/PageBasedView.js');
require('../app/controller/window/source/MeasureBasedView.js');
require('../app/view/window/image/ImageViewer.js');

const pageBasedController = controllers['EdiromOnline.controller.window.source.PageBasedView'];
const measureBasedController = controllers['EdiromOnline.controller.window.source.MeasureBasedView'];
const imageViewerConfig = controllers['EdiromOnline.view.window.image.ImageViewer'];

test('page-based view removes a visible layer when the active page has no SVG', () => {
    const removed = [];
    const pageView = {
        getActivePage: () => ({ get: () => 'page-2' }),
        imageViewer: { removeSVGOverlay: id => removed.push(id) }
    };

    responseText = '';
    pageBasedController.onOverlayVisiblityChange(
        pageView, { 'blue-pencil': true }, 'page-2', 'uri', {}
    );

    assert.deepEqual(removed, ['blue-pencil']);
});

test('page-based view ignores an empty response for a page that is no longer active', () => {
    const removed = [];
    const pageView = {
        getActivePage: () => ({ get: () => 'page-2' }),
        imageViewer: { removeSVGOverlay: id => removed.push(id) }
    };

    responseText = '';
    pageBasedController.onOverlayVisiblityChange(
        pageView, { 'blue-pencil': true }, 'page-1', 'uri', {}
    );

    assert.deepEqual(removed, []);
});

test('page-based view clears cached SVG data when the page lookup returns no layers', () => {
    const attributes = {};
    const imageViewer = {
        webComponent: {
            setAttribute(name, value) {
                attributes[name] = value;
            }
        },
        _layersData: { 'blue-pencil': '<svg></svg>' },
        _visibleLayers: ['blue-pencil'],
        addSVGOverlay: imageViewerConfig.addSVGOverlay,
        removeSVGOverlay: imageViewerConfig.removeSVGOverlay
    };
    const pageView = {
        getActivePage: () => ({ get: () => 'page-2' }),
        imageViewer
    };

    responseText = '[]';
    pageBasedController.onOverlayVisiblityChange(
        pageView, { 'blue-pencil': true }, 'page-2', 'uri', {}
    );

    assert.deepEqual(imageViewer._layersData, {});
    assert.deepEqual(imageViewer._visibleLayers, []);
    assert.deepEqual(JSON.parse(attributes['layers-data']), {});
    assert.deepEqual(JSON.parse(attributes['visible-layers']), []);
});

test('measure-based view removes a visible layer when the active page has no SVG', () => {
    const removed = [];
    const viewer = {
        imgId: 'page-2',
        removeSVGOverlay: id => removed.push(id)
    };

    responseText = '';
    measureBasedController.onOverlayVisiblityChange(
        viewer, { 'blue-pencil': true }, 'page-2', 'uri', {}
    );

    assert.deepEqual(removed, ['blue-pencil']);
});

test('measure-based view ignores an empty response for a page that is no longer active', () => {
    const removed = [];
    const viewer = {
        imgId: 'page-2',
        removeSVGOverlay: id => removed.push(id)
    };

    responseText = '';
    measureBasedController.onOverlayVisiblityChange(
        viewer, { 'blue-pencil': true }, 'page-1', 'uri', {}
    );

    assert.deepEqual(removed, []);
});

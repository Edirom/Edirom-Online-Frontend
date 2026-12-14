'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

let imageViewerConfig;

global.Ext = {
    define(name, config) {
        if (name === 'EdiromOnline.view.window.image.ImageViewer') {
            imageViewerConfig = config;
        }
    },
    apply(target, source) {
        return Object.assign(target, source);
    }
};
global.EdiromOnline = {};
global.getPreference = () => null;

require('../app/view/window/image/ImageViewer.js');

test('split measure shapes retain individual overlays and a navigation zone', () => {
    let zones;
    const viewer = {
        webComponent: {
            setAttribute(name, value) {
                if (name === 'zones-data') zones = JSON.parse(value);
            }
        },
        pageNumberById: () => 1,
        pushZonesData: imageViewerConfig.pushZonesData
    };

    imageViewerConfig.setMeasuresData.call(viewer, [
        {
            key: 'measure-42',
            shapeKey: 'zone-upper',
            pageId: 'page-1',
            ulx: 100,
            uly: 20,
            lrx: 300,
            lry: 100,
            name: '42'
        },
        {
            key: 'measure-42',
            shapeKey: 'zone-lower',
            pageId: 'page-1',
            ulx: 100,
            uly: 140,
            lrx: 300,
            lry: 220,
            name: '42'
        }
    ]);

    assert.equal(zones['measure:measure-42'].type, 'measure-navigation');
    assert.equal(zones['measure-shape:zone-upper'].label, '42');
    assert.equal(zones['measure-shape:zone-lower'].label, '42');
    assert.notEqual(
        zones['measure-shape:zone-upper'].group,
        zones['measure-shape:zone-lower'].group
    );
});

test('annotation filter groups separate classes by their taxonomy', () => {
    const groups = imageViewerConfig.getAnnotationFilterGroups.call({
        _annotationTaxonomyIds: {
            ediromCategory: ['articulation', 'dynamics'],
            editorial: ['editorial_note'],
            ediromPriority: ['high', 'low']
        }
    }, 'articulation editorial_note', 'high');

    assert.deepEqual(groups, {
        ediromCategory: ['articulation'],
        editorial: ['editorial_note'],
        ediromPriority: ['high']
    });
});

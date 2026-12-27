// @ts-nocheck: stands in for only a part of what castLabs provides.
// Loaded into the main process before the app, to act out the download of the first start.
const { components } = require('electron');

components.whenReady = () => new Promise((resolve) => setTimeout(resolve, 1_600, []));
components.status = () => ({ oimompecagnajdejgnnjijobebaeigek: { version: '4.10.0.0' } });

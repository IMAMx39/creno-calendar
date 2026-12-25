// The controllers are registered by hand, with the names given by StimulusBundle in a project.
import * as Turbo from '@hotwired/turbo';
import { Application } from '@hotwired/stimulus';
import LiveController from '@symfony/ux-live-component';
import CalendarController from '@imamx95/creno-calendar/controllers/calendar_controller.js';
import '@imamx95/creno-calendar/styles/creno.css';

window.Turbo = Turbo;
const app = Application.start();
app.register('live', LiveController);
app.register('imamx95--creno-calendar--calendar', CalendarController);

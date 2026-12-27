// /notify: sign up for emails about upcoming challenges, per category.
//   ?c=exercise or ?c=english preselects one category; utm_* params are stored with the signup.
import { LABELS, doneText, mountNotifyForm, savedSignup } from './notify-form.js';

const $ = (id) => document.getElementById(id);
const form = $('form');
const done = $('done');
$('year').textContent = new Date().getFullYear();

const only = new URLSearchParams(location.search).get('c');
if (LABELS[only]) for (const b of form.querySelectorAll('input[name=category]')) b.checked = b.value === only;

function showDone(categories) {
  $('done-text').textContent = doneText(categories);
  form.hidden = true;
  done.hidden = false;
}

// A return visit on the same device shows the confirmation instead of the form.
const saved = savedSignup();
if (saved) showDone(saved.categories);

$('again').addEventListener('click', () => {
  done.hidden = true;
  form.hidden = false;
  $('email').focus();
});

mountNotifyForm(form, { onDone: (categories) => { showDone(categories); done.focus(); } });

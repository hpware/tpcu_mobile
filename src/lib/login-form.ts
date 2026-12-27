type Form = {
  username: string;
  password: string;
  // Once a saved value is drawn, editing it must not remount the input.
  fill: 'none' | 'saved' | 'modified';
  intent: 'initial' | 'edited' | 'queued' | 'manual';
};

type Action =
  | { type: 'autofill'; username: string; password: string }
  | { type: 'username' | 'password'; value: string }
  | { type: 'queue' | 'cancel' | 'manual' };

export function initialForm(username: string): Form {
  return { username, password: '', fill: 'none', intent: 'initial' };
}

/** A saved password belongs to one unedited ID. An early Go applies only to
 * the exact fields on screen at that moment. */
export function loginForm(form: Form, action: Action): Form {
  switch (action.type) {
    case 'autofill':
      if (form.intent !== 'initial' || form.username !== action.username) return form;
      return { ...form, password: action.password, fill: 'saved' };
    case 'username':
      if (form.username !== action.value && form.fill !== 'none') {
        return { ...initialForm(action.value), intent: 'edited' };
      }
      return { ...form, username: action.value, intent: 'edited' };
    case 'password':
      return { ...form, password: action.value, fill: form.fill === 'none' ? 'none' : 'modified', intent: 'edited' };
    case 'queue':
      return { ...form, intent: 'queued' };
    case 'manual':
      return { ...form, intent: 'manual' };
    case 'cancel':
      return form.intent === 'edited' ? form : { ...form, intent: 'edited' };
  }
}

export function shouldSignIn(form: Form, logoutNotice: string | null, manual: boolean) {
  if (manual) return false;
  return form.intent === 'queued' || (form.intent === 'initial' && form.fill === 'saved' && !logoutNotice);
}

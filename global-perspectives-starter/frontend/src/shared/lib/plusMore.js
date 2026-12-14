// What a cut list says about the rest: ' +2' when `list` holds two more than the `max` shown, '' when nothing is left out.
export const plusMore = (list, max) => (list && list.length > max ? ` +${list.length - max}` : '');

export function moveOptionIndex(options: { disabled?: boolean }[], current: number, direction: 1 | -1) {
  if (current < 0 && direction === -1) current = 0;
  for (let step = 1; step <= options.length; step++) {
    const index = (current + direction * step + options.length) % options.length;
    if (!options[index].disabled) return index;
  }
  return -1;
}

export function normalizeOptionText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLocaleLowerCase();
}

export function inputLabels(text: string) {
  const names = [...text.matchAll(/^#define\s+([A-Z][A-Z0-9_]*)\s+(\S+)/gm)];
  const lines = ['// 생성: tools/headers/input_labels.mts'];
  for (const group of ['ev', 'input_prop', 'syn', 'key', 'rel', 'abs', 'sw', 'msc', 'led', 'rep', 'snd', 'ff', 'ff_status', 'mt_tool']) {
    lines.push(`static struct label ${group}_labels[] = {`);
    for (const [, name, value] of names) {
      if (!name.startsWith(group.toUpperCase() + '_') && !(group === 'key' && name.startsWith('BTN_'))) continue;
      if (group === 'ff' && name.startsWith('FF_STATUS_')) continue;
      if (/_(MAX|CNT)$/.test(name) || (value.startsWith('(') && value.includes('MAX'))) continue;
      lines.push(`        LABEL(${name}),`);
    }
    lines.push('        LABEL_END,', '};');
  }
  return lines.join('\n') + '\n';
}

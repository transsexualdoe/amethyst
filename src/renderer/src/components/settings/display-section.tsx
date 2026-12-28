import { TEXT_SIZES, type TextSize } from '@shared/settings';
import { useApp, useSettings } from '@/app/stores';
import { Segmented } from '@/components/ui/buttons';
import { Row, Section } from './section';

const NAMES: Record<TextSize, string> = { normal: 'Normal', large: 'Large', larger: 'Larger' };

export function DisplaySection() {
  const { report } = useApp();
  const textSize = useSettings((state) => state.settings.appearance.textSize);
  const update = useSettings((state) => state.update);
  return (
    <Section title="Display">
      <Row
        title="Text size"
        control={
          <div className="w-60 shrink-0">
            <Segmented
              label="Text size"
              value={textSize}
              options={TEXT_SIZES.map((value) => ({ value, label: NAMES[value] }))}
              onChange={(textSize) => void update({ appearance: { textSize } }).catch(report)}
            />
          </div>
        }
      >
        Also with Ctrl and + or −.
      </Row>
    </Section>
  );
}

import { useLocalization } from '@renderer/hooks/useLocalization';
import { Tag } from 'flashpoint-launcher';
import { useState } from 'react';
import { OpenIcon } from './OpenIcon';
import { TagInputField } from './TagInputField';

export type BannedTagsEditorProps = {
  bannedTags: string[];
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
  closeEditor: () => void;
};

function buildTags(names: string[]): Tag[] {
  return names.map(name => ({
    id: -1,
    name,
    aliases: [],
    description: '',
    dateModified: new Date().toISOString(),
    category: 'default',
  }));
}

export function BannedTagsEditor(props: BannedTagsEditorProps) {
  const allStrings = useLocalization();
  const strings = allStrings.config;
  const [editTag, setEditTag] = useState('');

  const onTagSubmit = (tag: string) => {
    const name = tag.trim();
    if (name !== '') {
      props.onAddTag(name);
    }
    setEditTag('');
  };

  return (
    <div className='tag-filter-editor__wrapper'>
      <div className='tag-filter-editor__buttons'>
        <div
          className='browse-right-sidebar__title-row__buttons__save-button'
          title={strings.saveAndClose}
          onClick={props.closeEditor}>
          <OpenIcon icon='check' />
        </div>
      </div>
      <div className='tag-filter-editor__header'>
        {strings.bannedTags}
      </div>
      <div className='tag-filter-editor__content'>
        <div className='tag-filter-editor__content-section'>
          <TagInputField
            tags={buildTags(props.bannedTags)}
            editable={true}
            text={editTag}
            placeholder={allStrings.tags.enterTag}
            suggestions={[]}
            categories={[]}
            renderIcon={() => <></>}
            onTagEditableSelect={(tag) => props.onRemoveTag(tag.name)}
            onChange={(event) => setEditTag(event.target.value)}
            onTagSubmit={onTagSubmit} />
        </div>
      </div>
    </div>
  );
}

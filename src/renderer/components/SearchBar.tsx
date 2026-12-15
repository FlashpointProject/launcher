import { useViewName } from '@renderer/hooks/search';
import { useAppDispatch, useAppSelector } from '@renderer/hooks/useAppSelector';
import { useLocalization } from '@renderer/hooks/useLocalization';
import { forceSearch, setAdvancedFilter, setExpanded, setExtOrder, setOrderBy, setOrderReverse, setSearchText } from '@renderer/store/search/slice';
import { getPlatformIconURL } from '@renderer/Util';
import { BackIn } from '@shared/back/types';
import { getDefaultAdvancedFilter } from '@shared/search/util';
import { formatString } from '@shared/utils/StringFormatter';
import { AdvancedFilter, AdvancedFilterToggle, Tag } from 'flashpoint-launcher';
import { SearchComponentProps } from 'flashpoint-launcher-renderer';
import * as React from 'react';
import { AutoSizer, List, ListRowProps } from 'react-virtualized';
import { DynamicComponent } from './DynamicComponent';
import { GameOrder } from './GameOrder';
import { OpenIcon } from './OpenIcon';
import { SimpleButton } from './SimpleButton';

export const categoryOrder = [
  'genre',
  'theme',
  'meta',
  'presence',
  'warning',
  'copyright',
  'default',
];

export function SearchBar() {
  const dispatch = useAppDispatch();
  const strings = useLocalization();
  const viewName = useViewName();
  const searchFilter = useAppSelector(state => state.search.views[viewName].searchFilter);
  const advancedFilter = useAppSelector(state => state.search.views[viewName].advancedFilter);
  const insidePlaylist = useAppSelector(state => state.search.views[viewName].selectedPlaylist !== undefined);
  const extOrder = useAppSelector(state => state.search.views[viewName].extOrder);
  const filtersExpanded = useAppSelector(state => state.search.views[viewName].expanded);
  const searchText = useAppSelector(state => state.search.views[viewName].text);
  const orderBy = useAppSelector(state => state.search.views[viewName].orderBy);
  const orderReverse = useAppSelector(state => state.search.views[viewName].orderReverse);
  const displaySettings = useAppSelector(state => state.main.displaySettings);
  const libraries = useAppSelector(state => state.main.libraries);
  const logoVersion = useAppSelector(state => state.main.logoVersion);
  const suggestions = useAppSelector(state => state.main.suggestions);
  const searchDropdowns = useAppSelector(state => state.search.dropdowns);
  const tagCategories = useAppSelector(state => state.tagCategories);
  const enableEditing = useAppSelector(state => state.preferences.enableEditing);
  const useCustomViews = useAppSelector(state => state.preferences.useCustomViews);

  const onTextChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    dispatch(setSearchText({
      view: viewName,
      text: event.target.value
    }));
    if (event.target.value === '') {
      dispatch(forceSearch({
        view: viewName,
        useCustomViews,
      }));
    }
  };

  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const onKeypress = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyF') {
      const element = searchInputRef.current;
      if (element) {
        element.select();
        event.preventDefault();
      }
    }

    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyD') {
      event.preventDefault();
      if (event.shiftKey) {
        dispatch(setAdvancedFilter({
          view: viewName,
          filter: getDefaultAdvancedFilter(),
        }));
      }
      dispatch(setSearchText({
        view: viewName,
        text: ''
      }));
      dispatch(forceSearch({
        view: viewName,
        useCustomViews,
      }));
      const element = searchInputRef.current;
      if (element) {
        element.select();
      }
    }
  };

  React.useEffect(() => {
    window.addEventListener('keypress', onKeypress);

    return () => {
      window.removeEventListener('keypress', onKeypress);
    };
  });

  const onToggleExpanded = (value: boolean) => {
    dispatch(setExpanded({
      view: viewName,
      expanded: value
    }));
  };

  const onInstalledChange = (value?: boolean) => {
    dispatch(setAdvancedFilter({
      view: viewName,
      filter: {
        ...advancedFilter,
        installed: value,
      }
    }));
  };

  const onLegacyChange = (value?: boolean) => {
    dispatch(setAdvancedFilter({
      view: viewName,
      filter: {
        ...advancedFilter,
        legacy: value,
      }
    }));
  };

  const onPlaylistOrderChange = (value?: boolean) => {
    dispatch(setAdvancedFilter({
      view: viewName,
      filter: {
        ...advancedFilter,
        playlistOrder: !!value,
      }
    }));
  };

  const onWhitelistFactory = (key: keyof AdvancedFilter) => {
    return (value: string) => {
      console.log(`${key}: ${value} - whitelist`);
      const existingFilter = advancedFilter[key] as Record<string, AdvancedFilterToggle>;
      const newValues = {
        ...existingFilter
      };
      if (value in newValues) {
        if (newValues[value] === 'blacklist') {
          newValues[value] = 'whitelist';
        } else {
          delete newValues[value];
        }
      } else {
        newValues[value] = 'whitelist';
      }

      dispatch(setAdvancedFilter({
        view: viewName,
        filter: {
          ...advancedFilter,
          [key]: newValues,
        }
      }));
    };
  };

  const onBlacklistFactory = (key: keyof AdvancedFilter) => {
    return (value: string) => {
      console.log(`${key}: ${value} - blacklist`);
      const existingFilter = advancedFilter[key] as Record<string, AdvancedFilterToggle>;
      const newValues = {
        ...existingFilter
      };
      if (value in newValues) {
        if (newValues[value] === 'whitelist') {
          newValues[value] = 'blacklist';
        } else {
          delete newValues[value];
        }
      } else {
        newValues[value] = 'blacklist';
      }

      dispatch(setAdvancedFilter({
        view: viewName,
        filter: {
          ...advancedFilter,
          [key]: newValues,
        }
      }));
    };
  };

  const onClearFactory = (key: keyof AdvancedFilter) => {
    return () => {
      dispatch(setAdvancedFilter({
        view: viewName,
        filter: {
          ...advancedFilter,
          [key]: [],
        }
      }));
    };
  };

  const onSetAndToggleFactory = (key: keyof AdvancedFilter) => {
    return (value: boolean) => {
      dispatch(setAdvancedFilter({
        view: viewName,
        filter: {
          ...advancedFilter,
          andToggles: {
            ...advancedFilter.andToggles,
            [key]: value
          }
        }
      }));
    };
  };

  const onWhitelistLibrary = onWhitelistFactory('library');
  const onBlacklistLibrary = onBlacklistFactory('library');
  const onClearLibraries = onClearFactory('library');
  const onSetAndToggleLibrary = onSetAndToggleFactory('library');

  const onWhitelistPlayMode = onWhitelistFactory('playMode');
  const onBlacklistPlayMode = onBlacklistFactory('playMode');
  const onClearPlayMode = onClearFactory('playMode');
  const onSetAndTogglePlayMode = onSetAndToggleFactory('playMode');

  const onWhitelistDeveloper = onWhitelistFactory('developer');
  const onBlacklistDeveloper = onBlacklistFactory('developer');
  const onClearDeveloper = onClearFactory('developer');
  const onSetAndToggleDeveloper = onSetAndToggleFactory('developer');

  const onWhitelistPublisher = onWhitelistFactory('publisher');
  const onBlacklistPublisher = onBlacklistFactory('publisher');
  const onClearPublisher = onClearFactory('publisher');
  const onSetAndTogglePublisher = onSetAndToggleFactory('publisher');

  const onWhitelistSeries = onWhitelistFactory('series');
  const onBlacklistSeries = onBlacklistFactory('series');
  const onClearSeries = onClearFactory('series');
  const onSetAndToggleSeries = onSetAndToggleFactory('series');

  const onWhitelistPlatform = onWhitelistFactory('platform');
  const onBlacklistPlatform = onBlacklistFactory('platform');
  const onClearPlatforms = onClearFactory('platform');
  const onSetAndTogglePlatform = onSetAndToggleFactory('platform');

  const onWhitelistTag = onWhitelistFactory('tags');
  const onBlacklistTag = onBlacklistFactory('tags');
  const onClearTags = onClearFactory('tags');
  const onSetAndToggleTags = onSetAndToggleFactory('tags');

  const onWhitelistRuffleSupport = onWhitelistFactory('ruffleSupport');
  const onBlacklistRuffleSupport = onBlacklistFactory('ruffleSupport');
  const onClearRuffleSupport = onClearFactory('ruffleSupport');
  const onSetAndToggleRuffleSupport = onSetAndToggleFactory('ruffleSupport');

  const simpleSelectItems = (values: string[] | null): SearchableSelectItem[] => {
    return values ? values.map(v => ({
      value: v,
      orderVal: v,
    })) : [];
  };

  const libraryItems = simpleSelectItems(libraries);
  const playModeItems = simpleSelectItems(suggestions.playMode);
  const platformItems = simpleSelectItems(suggestions.platforms);
  const developerItems = simpleSelectItems(searchDropdowns.developers);
  const publisherItems = simpleSelectItems(searchDropdowns.publishers);
  const seriesItems = simpleSelectItems(searchDropdowns.series);
  const ruffleSupportItems: SearchableSelectItem[] = [{
    value: '',
    orderVal: ''
  }, {
    value: 'standalone',
    orderVal: 'Standalone'
  }];
  const tagItems = searchDropdowns.tags ? searchDropdowns.tags.map(tag => {
    const categoryId = tag.category ? categoryOrder.indexOf(tag.category) : 99999;
    return {
      value: tag.name,
      orderVal: `${categoryId} ${tag.name} ${tag.aliases.join((' '))}`,
      tag: tag,
    };
  }) : [];

  const genSelectItem = (missing: string): SearchableSelectItem => {
    return {
      value: missing,
      orderVal: `zzzzzzz${missing}`,
    };
  };

  const genTagItem = (missing: string): TagSelectItem => {
    return {
      tag: {
        id: -1,
        name: missing,
        category: 'default',
        dateModified: '',
        aliases: [missing],
        description: '',
      },
      orderVal: `zzzzzzz${missing}`,
      value: missing,
    };
  };

  const platformLabelRenderer = (item: SearchableSelectItem) => {
    const platformIcon = getPlatformIconURL(item.value, logoVersion);

    return (
      <div className='platform-label-row'>
        <div
          className="dropdown-icon dropdown-icon-image"
          style={{ backgroundImage: `url('${platformIcon}')` }} />
        <div className="searchable-select-dropdown-item-title">
          {item.value}
        </div>
      </div>
    );
  };

  const tagLabelRenderer = (item: TagSelectItem) => {
    const category = tagCategories.find(t => t.name === item.tag.category);

    return (
      <div className='platform-label-row'>
        <div
          className="dropdown-icon dropdown-icon-image">
          <OpenIcon
            className='curate-tag__icon'
            color={category ? category.color : '#FFFFFF'}
            icon='tag' />
        </div>
        <div className="searchable-select-dropdown-item-title">
          {item.tag.name}
        </div>
      </div>
    );
  };

  const onClearSearch = (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
    if (event.shiftKey) {
      dispatch(setAdvancedFilter({
        view: viewName,
        filter: getDefaultAdvancedFilter(),
      }));
    }
    dispatch(setSearchText({
      view: viewName,
      text: ''
    }));
    dispatch(forceSearch({
      view: viewName,
      useCustomViews,
    }));
  };

  // Force focus search when coming into view
  React.useEffect(() => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [viewName]);

  const searchComponentProps: SearchComponentProps = {
    advancedFilter: advancedFilter,
    setAdvancedFilter: (advFilter) => {
      dispatch(setAdvancedFilter({
        view: viewName,
        filter: advFilter,
      }));
    }
  };

  return (
    <div className='search-bar-wrapper search-bar-wrapper--expanded-simple'>
      <div className="search-bar">
        <div className="search-bar-icon">
          <OpenIcon icon='magnifying-glass' />
        </div>
        <div className='search-bar-text-input-wrapper'>
          <input
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                dispatch(forceSearch({
                  view: viewName,
                  useCustomViews,
                }));
              }
            }}
            ref={searchInputRef}
            placeholder={strings.app.searchPlaceholder}
            className='search-bar-text-input'
            value={searchText}
            onChange={onTextChange} />
          <div
            className="search-bar-text-input-icon"
            onClick={onClearSearch}>
            <OpenIcon icon='circle-x'/>
          </div>
        </div>
        <GameOrder
          orderBy={orderBy}
          orderReverse={orderReverse}
          extOrder={extOrder}
          onChange={(event) => {
            dispatch(setOrderBy({
              view: viewName,
              value: event.orderBy
            }));
            dispatch(setOrderReverse({
              view: viewName,
              value: event.orderReverse
            }));
            dispatch(setExtOrder({
              view: viewName,
              value: event.extOrder
            }));
          }} />
        <SimpleButton
          style={{ height: '100%' }}
          value={filtersExpanded ? strings.browse.hideFilters : strings.browse.showFilters }
          onClick={() => onToggleExpanded(!filtersExpanded)} />
      </div>
      {filtersExpanded && (
        <div className='search-bar-expansion search-bar-expansion-simple'>
          <ThreeStateCheckbox
            title={strings.browse.installed}
            value={advancedFilter.installed}
            onChange={onInstalledChange} />
          {enableEditing && (
            <ThreeStateCheckbox
              title={strings.browse.legacyGame}
              value={advancedFilter.legacy}
              onChange={onLegacyChange} />
          )}
          {insidePlaylist && (
            <ThreeStateCheckbox
              title={strings.browse.usePlaylistOrder}
              value={advancedFilter.playlistOrder}
              twoState={true}
              onChange={onPlaylistOrderChange} />
          )}
          {useCustomViews && (
            <SearchableSelect
              title={strings.browse.library}
              items={libraryItems}
              andToggle={advancedFilter.andToggles.library}
              selected={advancedFilter.library}
              generateItem={genSelectItem}
              onWhitelist={onWhitelistLibrary}
              onBlacklist={onBlacklistLibrary}
              onClear={onClearLibraries}
              onSetAndToggle={onSetAndToggleLibrary}
              mapName={(item) => {
                return strings.libraries[item] || item;
              }} />
          )}
          <SearchableSelect
            title={strings.browse.ruffleSupport}
            items={ruffleSupportItems}
            andToggle={advancedFilter.andToggles.ruffleSupport}
            selected={advancedFilter.ruffleSupport}
            generateItem={genSelectItem}
            onWhitelist={onWhitelistRuffleSupport}
            onBlacklist={onBlacklistRuffleSupport}
            onClear={onClearRuffleSupport}
            onSetAndToggle={onSetAndToggleRuffleSupport} />
          <SearchableSelect
            title={strings.app.developer}
            items={developerItems}
            andToggle={advancedFilter.andToggles.developer}
            selected={advancedFilter.developer}
            generateItem={genSelectItem}
            onWhitelist={onWhitelistDeveloper}
            onBlacklist={onBlacklistDeveloper}
            onClear={onClearDeveloper}
            onSetAndToggle={onSetAndToggleDeveloper} />
          <SearchableSelect
            title={strings.browse.publisher}
            items={publisherItems}
            andToggle={advancedFilter.andToggles.publisher}
            selected={advancedFilter.publisher}
            generateItem={genSelectItem}
            onWhitelist={onWhitelistPublisher}
            onBlacklist={onBlacklistPublisher}
            onClear={onClearPublisher}
            onSetAndToggle={onSetAndTogglePublisher} />
          <SearchableSelect
            title={strings.browse.series}
            items={seriesItems}
            andToggle={advancedFilter.andToggles.series}
            selected={advancedFilter.series}
            generateItem={genSelectItem}
            onWhitelist={onWhitelistSeries}
            onBlacklist={onBlacklistSeries}
            onClear={onClearSeries}
            onSetAndToggle={onSetAndToggleSeries} />
          <SearchableSelect
            title={strings.browse.playMode}
            items={playModeItems}
            andToggle={advancedFilter.andToggles.playMode}
            selected={advancedFilter.playMode}
            generateItem={genSelectItem}
            onWhitelist={onWhitelistPlayMode}
            onBlacklist={onBlacklistPlayMode}
            onClear={onClearPlayMode}
            onSetAndToggle={onSetAndTogglePlayMode} />
          <SearchableSelect
            title={strings.browse.platform}
            items={platformItems}
            andToggle={advancedFilter.andToggles.platform}
            labelRenderer={platformLabelRenderer}
            selected={advancedFilter.platform}
            generateItem={genSelectItem}
            onWhitelist={onWhitelistPlatform}
            onBlacklist={onBlacklistPlatform}
            onClear={onClearPlatforms}
            onSetAndToggle={onSetAndTogglePlatform} />
          <SearchableSelect
            title={strings.browse.tags}
            items={tagItems}
            andToggle={advancedFilter.andToggles.tags}
            labelRenderer={tagLabelRenderer}
            selected={advancedFilter.tags}
            generateItem={genTagItem}
            onWhitelist={onWhitelistTag}
            onBlacklist={onBlacklistTag}
            onClear={onClearTags}
            onSetAndToggle={onSetAndToggleTags} />
          { displaySettings.searchComponents.map((name) => {
            return (
              <DynamicComponent key={name} name={name} props={searchComponentProps}/>
            );
          }) }
          <div
            className='search-bar-simple-box searchable-select-title search-bar-button'
            onClick={() => {
              window.Shared.back.send(BackIn.DOWNLOAD_SEARCH_RESULTS, searchFilter);
            }}>
            <div>Download Results</div>
            <OpenIcon icon='data-transfer-download'/>
          </div>
        </div>
      )}
    </div>
  );
}


type ThreeStateCheckboxProps = {
  value?: boolean;
  title: string;
  twoState?: boolean;
  onChange: (value?: boolean) => void;
}

function ThreeStateCheckbox(props: ThreeStateCheckboxProps) {
  const { value, onChange, title, twoState } = props;

  const handleClick = () => {
    if (twoState) {
      if (value === true) {
        onChange(false);
      } else if (value === false) {
        onChange(true);
      }
    } else {
      if (value === true) {
        onChange(false);
      } else if (value === false) {
        onChange(undefined);
      } else {
        onChange(true);
      }
    }
  };

  // Cycles on left click, clears on right click
  return (
    <div className='search-bar-simple-box' onClick={handleClick}>
      <b>{title}</b>
      <div className='three-state-checkbox' onContextMenu={() => onChange(undefined)}>
        {value === true && <OpenIcon icon='check' />}
        {value === false && <OpenIcon icon='x' />}
        {value === undefined && <div></div>}
      </div>
    </div>
  );
}

type SearchableSelectProps<T extends SearchableSelectItem> = {
  title: string;
  items: T[];
  andToggle: boolean;
  selected: Record<string, AdvancedFilterToggle>;
  onWhitelist: (value: string) => void;
  onBlacklist: (value: string) => void;
  onClear: () => void;
  onSetAndToggle: (value: boolean) => void;
  mapName?: (name: string) => string;
  labelRenderer?: (item: T, selected: boolean) => React.JSX.Element;
  generateItem: (missing: string) => T;
}

type SearchableSelectItem = {
  value: string;
  orderVal: string;
}

type TagSelectItem = {
  tag: Tag;
} & SearchableSelectItem;

export function SearchableSelect<T extends SearchableSelectItem>(props: SearchableSelectProps<T>) {
  const { title, items, selected, andToggle, generateItem, onWhitelist, onBlacklist, onClear, onSetAndToggle, mapName, labelRenderer } = props;
  const [expanded, setExpanded] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  const onToggleExpanded = () => {
    setExpanded(!expanded);
  };

  // Close dropdown when clicking outside of it
  const handleClickOutside = (event: any) => {
    if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
      setExpanded(false);
    }
  };

  React.useEffect(() => {
    // Add event listener to handle clicks outside the dropdown
    document.addEventListener('mousedown', handleClickOutside);

    // Cleanup the event listener on component unmount
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  });

  return (
    <div
      className='search-bar-simple-box'
      onClick={onToggleExpanded}
      onContextMenu={onClear}>
      <div
        className="searchable-select"
        ref={dropdownRef}>
        <div className="searchable-select-header">
          <div className="searchable-select-title">{title}</div>
          {Object.keys(selected).length > 0 && (
            <div className="searchable-select-number">{Object.keys(selected).length}</div>
          )}
          <div className="searchable-select-chevron">
            {expanded ? (
              <OpenIcon icon='chevron-top' />
            ) : (
              <OpenIcon icon='chevron-bottom' />
            )}
          </div>
        </div>
        {expanded && (
          <SearchableSelectDropdown
            items={items}
            generateItem={generateItem}
            andToggle={andToggle}
            onWhitelist={onWhitelist}
            onBlacklist={onBlacklist}
            selected={selected}
            mapName={mapName}
            onSetAndToggle={onSetAndToggle}
            labelRenderer={labelRenderer}
          />
        )}
      </div>
    </div>
  );
}

type SearchableSelectDropdownProps<T extends SearchableSelectItem> = {
  items: T[];
  generateItem: (missing: string) => T;
  andToggle: boolean;
  selected: Record<string, AdvancedFilterToggle>;
  labelRenderer?: (item: T, selected: boolean) => React.JSX.Element;
  mapName?: (id: string) => string;
  onWhitelist: (item: string) => void;
  onBlacklist: (item: string) => void;
  onSetAndToggle: (value: boolean) => void;
}

const reservedKeys = ['Shift', 'Control', 'Escape', 'Alt', 'AltGraph', 'Super', 'Hyper'];

function SearchableSelectDropdown<T extends SearchableSelectItem>(props: SearchableSelectDropdownProps<T>) {
  const strings = useLocalization();
  const { items: rawItems, selected, generateItem, onWhitelist, onBlacklist, mapName, labelRenderer } = props;
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [search, setSearch] = React.useState('');
  const [selectedIndex, setSelectedIndex] = React.useState(-1); // Track the selected index

  const getOrderedItems = (items: T[]) => {
    const newItems = [...items];
    const missingItems = { ...selected };
    for (const item of newItems) {
      if (item.value in missingItems) {
        delete missingItems[item.value];
      }
    }
    for (const missingItem of Object.keys(missingItems)) {
      newItems.push(generateItem(missingItem));
    }
    return newItems.sort((a, b) => a.orderVal.localeCompare(b.orderVal));
  };

  const items = getOrderedItems(rawItems);
  const [storedItems, setStoredItems] = React.useState(items); // 'cache' the items

  // Split the items into 2 halves - Selected and not selected, then merge

  const getFilteredItems = () => {
    const lowerSearch = search.toLowerCase().replace(/\s+/g, '');
    const selectedItems = storedItems.filter((item) => item.value in selected);
    selectedItems.sort((a, b) => {
      if (selected[a.value] === 'whitelist' && selected[b.value] === 'blacklist') {
        return 1;
      }
      if (selected[b.value] === 'whitelist' && selected[a.value] === 'blacklist') {
        return -1;
      }
      return a.value.toLowerCase().localeCompare(b.value.toLowerCase());
    });

    return [
      ...selectedItems,
      ...storedItems.filter((item) => !(item.value in selected) && item.orderVal.toLowerCase().replace(/\s+/g, '').includes(lowerSearch)),
    ];
  };
  const filteredItems = getFilteredItems();

  // Handle arrow key navigation when the input field is focused
  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)) {
      // Move selection down
      setSelectedIndex((prevIndex) => {
        let newIndex = prevIndex + 1;
        if (newIndex > filteredItems.length - 1) {
          newIndex = 0;
        }
        return newIndex;
      });
      event.preventDefault(); // Prevent default input behavior
    } else if (event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey)) {
      // Move selection up
      setSelectedIndex((prevIndex) => {
        let newIndex = prevIndex - 1;
        if (newIndex < 0) {
          newIndex = filteredItems.length - 1;
        }
        return newIndex;
      });
      event.preventDefault(); // Prevent default input behavior
    } else if (event.key === 'Enter') {
      // Select the currently highlighted item
      const item = filteredItems[selectedIndex];
      if (item) {
        if (item.value in selected) {
          onBlacklist(item.value); // This will cycle from white -> black and black -> none
        } else {
          onWhitelist(item.value);
        }
      }
      event.preventDefault(); // Prevent form submission or other default behavior
    } else if (!reservedKeys.includes(event.key)) {
      // Search has changed, clear
      setSelectedIndex(-1);
    }
  };

  // Update the stored items when all selections removed
  // Too difficult to do this any other way
  React.useEffect(() => {
    if (Object.keys(selected).length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStoredItems(items);
    }
  }, [items, selected]);

  const handleItemClick = (itemValue: string, index: number) => {
    onWhitelist(itemValue);
    // Always make sure the input is focused
    inputRef.current?.focus();
    // Update the selected index
    setSelectedIndex(index);
  };

  const handleItemContextMenu = (event: React.MouseEvent, itemValue: string, index: number) => {
    event.stopPropagation(); // Prevent onClear getting hit above
    onBlacklist(itemValue);
    // Always make sure the input is focused
    inputRef.current?.focus();
    // Update the selected index
    setSelectedIndex(index);
  };

  const rowRenderer = (props: ListRowProps) => {
    const { style, index } = props;
    const item = filteredItems[props.index];

    const marked = item.value in selected;
    const isSelected = index === selectedIndex;

    if (labelRenderer !== undefined) {
      return (
        <div
          style={style}
          title={item.orderVal ? (mapName ? mapName(item.orderVal) : item.orderVal) : 'None'}
          className={`searchable-select-dropdown-item ${marked && 'searchable-select-dropdown-item--selected'} ${isSelected && 'searchable-select-dropdown-item--highlighted'}`}
          onClick={() => handleItemClick(item.value, index)}
          onContextMenu={(e) => handleItemContextMenu(e, item.value, index)}
          key={item.value}>
          {labelRenderer(item, marked)}
          {marked && (
            <div className="searchable-select-dropdown-item-marked">
              { selected[item.value] === 'whitelist' ? (
                <OpenIcon icon='check' />
              ) : (
                <OpenIcon icon='x' />
              )}
            </div>
          )}
        </div>
      );
    } else {
      return (
        <div
          style={style}
          title={item.orderVal ? (mapName ? mapName(item.orderVal) : item.orderVal) : 'None'}
          className={`searchable-select-dropdown-item ${marked && 'searchable-select-dropdown-item--selected'} ${isSelected && 'searchable-select-dropdown-item--highlighted'}`}
          onClick={() => handleItemClick(item.value, index)}
          onContextMenu={(e) => handleItemContextMenu(e, item.value, index)}
          key={item.value}>
          <div className="searchable-select-dropdown-item-title">
            {item.orderVal ? (mapName ? mapName(item.orderVal) : item.orderVal) : <i>None</i>}
          </div>
          {marked && (
            <div className="searchable-select-dropdown-item-marked">
              { selected[item.value] === 'whitelist' ? (
                <OpenIcon icon='check' />
              ) : (
                <OpenIcon icon='x' />
              )}
            </div>
          )}
        </div>
      );
    }


  };

  React.useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  const searchPlaceholder = formatString(strings.app.searchPlaceholderCountable, props.items.length.toLocaleString()) as string;

  return (
    <div
      onClick={(event) => {
        // Prevent bubble up
        event.stopPropagation();
      }}
      onContextMenu={(event) => {
        // Prevent bubble up
        event.stopPropagation();
      }}
      onKeyDown={handleInputKeyDown}
      className="searchable-select-dropdown">
      <div className='searchable-select-dropdown-upper'>
        <input
          ref={inputRef}
          className="searchable-select-dropdown-search-bar"
          value={search}
          placeholder={searchPlaceholder}
          onChange={(event) => setSearch(event.currentTarget.value)} />
        <SimpleButton
          className='searchable-select-dropdown-toggle'
          onClick={() => props.onSetAndToggle(!props.andToggle)}
          value={props.andToggle ? strings.misc.andCapitals : strings.misc.orCapitals } />
      </div>
      <div className="searchable-select-dropdown-results simple-scroll">
        <AutoSizer>
          {({ width, height }) => {
            return (
              <List
                className="simple-scroll"
                width={width}
                height={height}
                overscanRowCount={20}
                rowCount={filteredItems.length}
                rowHeight={30}
                rowRenderer={rowRenderer}
                scrollToIndex={selectedIndex}
              />
            );
          }}
        </AutoSizer>
      </div>
    </div>
  );
}

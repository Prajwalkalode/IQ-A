import { useId, useState } from 'react'

function QuestionSearchFilters({
  search,
  onSearchChange,
  availableTags,
  selectedTags,
  onSelectedTagsChange,
  tagMatch,
  onTagMatchChange,
  isLoadingTags = false,
  tagError = '',
  onRetryTags,
  disabled = false,
}) {
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const controlId = useId()

  const toggleTag = (tag) => {
    onSelectedTagsChange(
      selectedTags.includes(tag)
        ? selectedTags.filter((selectedTag) => selectedTag !== tag)
        : [...selectedTags, tag],
    )
  }

  return (
    <div className="question-search-filters">
      <div className="question-search-toolbar">
        <label className="question-search-input" htmlFor={`${controlId}-search`}>
          <span className="visually-hidden">Search question text</span>
          <input
            id={`${controlId}-search`}
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search questions"
            maxLength={200}
            disabled={disabled}
          />
        </label>
        <button
          className="button button-secondary question-tag-filter-toggle"
          type="button"
          aria-expanded={isFilterOpen}
          onClick={() => setIsFilterOpen((open) => !open)}
          disabled={disabled}
        >
          Filter by tags{selectedTags.length ? ` (${selectedTags.length})` : ''}
        </button>
      </div>

      {isFilterOpen ? (
        <section className="question-tag-filter-panel" aria-label="Filter questions by tags">
          <div className="question-tag-filter-heading">
            <strong>Tags</strong>
            <button
              className="question-text-button"
              type="button"
              disabled={disabled || !selectedTags.length}
              onClick={() => {
                onSelectedTagsChange([])
                onTagMatchChange('any')
              }}
            >
              Clear tags
            </button>
          </div>
          {isLoadingTags ? <p className="question-helper" role="status">Loading tags…</p> : null}
          {tagError ? (
            <div className="question-feedback question-feedback-error" role="alert">
              <span>{tagError}</span>
              {onRetryTags ? (
                <button className="question-text-button" type="button" onClick={onRetryTags}>
                  Try again
                </button>
              ) : null}
            </div>
          ) : null}
          {!isLoadingTags && !tagError && availableTags.length === 0 ? (
            <p className="question-helper">No tags have been added to questions for this subject yet.</p>
          ) : null}
          {availableTags.length ? (
            <div className="question-tag-filter-options">
              {availableTags.map((tag) => (
                <label key={tag}>
                  <input
                    type="checkbox"
                    checked={selectedTags.includes(tag)}
                    onChange={() => toggleTag(tag)}
                    disabled={disabled}
                  />
                  <span>{tag}</span>
                </label>
              ))}
            </div>
          ) : null}
          {selectedTags.length > 1 ? (
            <fieldset className="question-tag-match-mode">
              <legend>Match selected tags</legend>
              <label>
                <input
                  type="radio"
                  name={`${controlId}-match-mode`}
                  value="any"
                  checked={tagMatch === 'any'}
                  onChange={() => onTagMatchChange('any')}
                  disabled={disabled}
                />
                Any selected tag (OR)
              </label>
              <label>
                <input
                  type="radio"
                  name={`${controlId}-match-mode`}
                  value="all"
                  checked={tagMatch === 'all'}
                  onChange={() => onTagMatchChange('all')}
                  disabled={disabled}
                />
                All selected tags (AND)
              </label>
            </fieldset>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}

export default QuestionSearchFilters

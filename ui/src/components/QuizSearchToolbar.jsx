function QuizSearchToolbar({ quizSearch, onSearchChange, visibleCount }) {
  return (
    <div className="quiz-search">
      <label>
        <span>Search by quiz ID</span>
        <input
          type="search"
          value={quizSearch}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Example: computer"
        />
      </label>
      <p>
        {quizSearch.trim()
          ? `${visibleCount} matching quiz${visibleCount === 1 ? '' : 'zes'}`
          : 'Showing the 5 most recently created quizzes'}
      </p>
    </div>
  )
}

export default QuizSearchToolbar

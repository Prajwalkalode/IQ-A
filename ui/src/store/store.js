import { configureStore } from '@reduxjs/toolkit'
import appReducer from './appSlice'

function createAppStore(preloadedState) {
  return configureStore({
    reducer: {
      app: appReducer,
    },
    preloadedState,
  })
}

const store = createAppStore()

export default store

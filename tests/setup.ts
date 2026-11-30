import { configure } from '@solidjs/testing-library'

// The viewer's views are lazy chunks: the first one a test file opens is transformed on demand, which takes seconds on
// a busy machine. waitFor / findBy* default to 1 s and failed there, so give them room (a passing wait returns at once).
configure({ asyncUtilTimeout: 5000 })

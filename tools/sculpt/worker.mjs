// Считает глину по частям: сетку расстояний и нормали с затенением.
import {parentPort, workerData} from 'node:worker_threads'
import {fillBlocks, shade} from './mesh.mjs'

const {clay} = (await import(`./${workerData}.mjs`)).default
parentPort.on('message', job => {
  if (job.kind === 'grid') parentPort.postMessage(fillBlocks(clay, job))
  else {
    shade(clay, job)
    parentPort.postMessage(0)
  }
})

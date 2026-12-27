// Считает глину по частям: сетку расстояний и нормали с затенением.
import {parentPort, workerData} from 'node:worker_threads'
import {fillBlocks, shade} from './mesh.mjs'

const {clay, metal} = (await import(`./${workerData}.mjs`)).default
parentPort.on('message', job => {
  if (job.kind === 'grid') parentPort.postMessage(fillBlocks(clay, job))
  else {
    shade(clay, metal, job)
    parentPort.postMessage(0)
  }
})

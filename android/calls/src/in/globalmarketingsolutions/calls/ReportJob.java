package in.globalmarketingsolutions.calls;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Sends the call times that could not be sent right after the call. */
public class ReportJob extends JobService {
    @Override
    public boolean onStartJob(final JobParameters job) {
        new Thread(() -> jobFinished(job, !Reports.sendAll(getApplicationContext()))).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters job) {
        return true;
    }
}
